import {
  DEFAULT_CDP_PROFILE,
  type CdpProfile,
  type PlanEvent,
  type TypingPlan,
} from '../planner/schema';
import type { Transport } from './transport';

export type PlayerPhase =
  | 'idle'
  | 'countdown'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';

export interface PlayerSnapshot {
  phase: PlayerPhase;
  currentIndex: number;
  totalEvents: number;
  currentUnitId: number | null;
  totalUnits: number;
  elapsedMs: number;
  totalDurationMs: number;
  countdownRemainingSec: number;
  hasActiveComposition: boolean;
  avgRttMs: number;
  throttleFactor: number;
  pauseReason: string | null;
  errorMessage: string | null;
  warningMessage: string | null;
}

export interface PlayerOptions {
  profile?: CdpProfile;
  countdownSeconds?: number;
  onStateChange?: (snapshot: PlayerSnapshot) => void;
  now?: () => number;
}

/**
 * Executes a TypingPlan event-by-event over a Transport using absolute-time scheduling.
 * Guarantees safe cancellation of active IME composition on pause or stop, and rewinds
 * resume points to the start of the interrupted unit (`resumable: true`).
 */
export class Player {
  private readonly transport: Transport;
  private profile: CdpProfile;
  private readonly onStateChange?: (snapshot: PlayerSnapshot) => void;
  private readonly now: () => number;

  private plan: TypingPlan | null = null;
  private phase: PlayerPhase = 'idle';
  private currentIndex = 0;
  private hasActiveComposition = false;
  private countdownRemainingSec = 0;
  private pauseReason: string | null = null;
  private errorMessage: string | null = null;
  private warningMessage: string | null = null;

  private rttWindow: number[] = [];
  private throttleFactor = 1.0;

  private loopRunId = 0;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSleepResolve: (() => void) | null = null;
  private inFlightCommand: Promise<void> | null = null;
  private pauseInFlight: Promise<void> | null = null;
  private pauseRequested = false;
  private stopRequested = false;
  private elapsedMs = 0;

  constructor(transport: Transport, options: PlayerOptions = {}) {
    this.transport = transport;
    this.profile = options.profile ?? DEFAULT_CDP_PROFILE;
    this.onStateChange = options.onStateChange;
    this.now = options.now ?? (() => Date.now());
  }

  setProfile(profile: CdpProfile): void {
    this.profile = profile;
  }

  getSnapshot(): PlayerSnapshot {
    const events = this.plan?.events ?? [];
    const currentEvent = events[this.currentIndex];
    const avgRttMs =
      this.rttWindow.length === 0
        ? 0
        : Math.round(this.rttWindow.reduce((a, b) => a + b, 0) / this.rttWindow.length);

    return {
      phase: this.phase,
      currentIndex: this.currentIndex,
      totalEvents: events.length,
      currentUnitId: currentEvent ? currentEvent.unitId : null,
      totalUnits: this.plan?.units.length ?? 0,
      elapsedMs: this.elapsedMs,
      totalDurationMs: this.plan?.totalDurationMs ?? 0,
      countdownRemainingSec: this.countdownRemainingSec,
      hasActiveComposition: this.hasActiveComposition,
      avgRttMs,
      throttleFactor: this.throttleFactor,
      pauseReason: this.pauseReason,
      errorMessage: this.errorMessage,
      warningMessage: this.warningMessage,
    };
  }

  private emit(): void {
    this.onStateChange?.(this.getSnapshot());
  }

  private cancelPendingSleep(): void {
    if (this.pendingTimer !== null) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.pendingSleepResolve) {
      const resolve = this.pendingSleepResolve;
      this.pendingSleepResolve = null;
      resolve();
    }
  }

  private interruptibleSleep(ms: number): Promise<void> {
    if (ms <= 0 || this.pauseRequested || this.stopRequested) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.pendingSleepResolve = resolve;
      this.pendingTimer = setTimeout(() => {
        this.pendingTimer = null;
        this.pendingSleepResolve = null;
        resolve();
      }, ms);
    });
  }

  private findResumableIndexFor(index: number): number {
    if (!this.plan || index <= 0) return 0;
    const events = this.plan.events;
    const clamped = Math.min(index, events.length - 1);
    const targetUnitId = events[clamped].unitId;
    for (let i = clamped; i >= 0; i--) {
      if (events[i].unitId !== targetUnitId) {
        return i + 1;
      }
      if (events[i].resumable) {
        return i;
      }
    }
    return 0;
  }

  /**
   * Starts playing a TypingPlan from event 0 (with optional countdown seconds).
   */
  async start(plan: TypingPlan, countdownSeconds = 0): Promise<void> {
    if (this.phase === 'running' || this.phase === 'countdown') {
      await this.stop();
    }
    this.plan = plan;
    this.currentIndex = 0;
    this.elapsedMs = 0;
    this.hasActiveComposition = false;
    this.pauseReason = null;
    this.errorMessage = null;
    this.warningMessage = null;
    this.rttWindow = [];
    this.throttleFactor = 1.0;
    this.pauseRequested = false;
    this.stopRequested = false;

    const runId = ++this.loopRunId;

    if (countdownSeconds > 0) {
      this.phase = 'countdown';
      for (let sec = countdownSeconds; sec > 0; sec--) {
        if (this.stopRequested || this.pauseRequested || runId !== this.loopRunId) return;
        this.countdownRemainingSec = sec;
        this.emit();
        await this.interruptibleSleep(1000);
      }
      this.countdownRemainingSec = 0;
      if (this.stopRequested || this.pauseRequested || runId !== this.loopRunId) return;
    }

    await this.runLoop(runId);
  }

  /**
   * Resumes a paused plan from the saved unit boundary.
   */
  async resume(): Promise<void> {
    if (this.phase !== 'paused' || !this.plan) return;
    this.pauseRequested = false;
    this.stopRequested = false;
    this.pauseReason = null;
    this.errorMessage = null;
    this.warningMessage = null;
    const runId = ++this.loopRunId;
    await this.runLoop(runId);
  }

  /**
   * Pauses execution safely: deduplicates concurrent pause requests, awaits in-flight command,
   * cancels active composition, and rewinds `currentIndex` to the start of the interrupted unit.
   */
  async pause(reason = 'ユーザーによる一時停止'): Promise<void> {
    if (this.pauseInFlight) {
      return this.pauseInFlight;
    }
    if (this.phase !== 'running' && this.phase !== 'countdown') return;

    const doPause = async () => {
      this.pauseRequested = true;
      this.pauseReason = reason;
      this.cancelPendingSleep();

      if (this.inFlightCommand) {
        await this.inFlightCommand.catch(() => undefined);
      }

      if (this.stopRequested) return;

      const hadActiveComp = this.hasActiveComposition;
      if (hadActiveComp) {
        this.hasActiveComposition = false;
        this.currentIndex = this.findResumableIndexFor(Math.max(0, this.currentIndex - 1));
        try {
          await this.transport.cancelComposition(this.profile);
        } catch {
          this.warningMessage = '一時停止時の変換キャンセルに失敗しました。変換中テキストが残っていないか確認してください。';
        }
      }

      if (this.stopRequested) return;

      this.phase = 'paused';
      this.countdownRemainingSec = 0;
      this.emit();
    };

    this.pauseInFlight = doPause().finally(() => {
      this.pauseInFlight = null;
    });
    return this.pauseInFlight;
  }

  /**
   * Stops execution immediately, awaits any in-flight command, and cancels active composition.
   */
  async stop(warningMessage?: string): Promise<void> {
    this.stopRequested = true;
    this.loopRunId++;
    this.cancelPendingSleep();

    if (this.inFlightCommand) {
      await this.inFlightCommand.catch(() => undefined);
    }

    if (this.hasActiveComposition) {
      try {
        await this.transport.cancelComposition(this.profile);
      } catch {
        this.warningMessage =
          warningMessage ??
          '停止時の変換キャンセルに失敗しました。変換中の文字が残っている可能性があります。';
      }
      this.hasActiveComposition = false;
    } else if (warningMessage) {
      this.warningMessage = warningMessage;
    }

    this.phase = 'stopped';
    this.countdownRemainingSec = 0;
    this.emit();
  }

  /**
   * Called by the Service Worker when `chrome.debugger.onDetach` fires unexpectedly.
   * Since CDP commands can no longer be sent, warns if a composition was active.
   */
  handleUnexpectedDetach(reason: string): void {
    this.stopRequested = true;
    this.loopRunId++;
    this.cancelPendingSleep();
    const hadComp = this.hasActiveComposition;
    this.hasActiveComposition = false;
    this.phase = 'stopped';
    this.countdownRemainingSec = 0;
    this.warningMessage = hadComp
      ? `デバッガが切断されました（${reason}）。変換中の文字がドキュメントに残っている可能性があります。`
      : `デバッガが切断されました（${reason}）。`;
    this.emit();
  }

  private recordRtt(rttMs: number): void {
    this.rttWindow.push(rttMs);
    if (this.rttWindow.length > 10) {
      this.rttWindow.shift();
    }
    const avg = this.rttWindow.reduce((a, b) => a + b, 0) / this.rttWindow.length;
    if (avg > this.profile.autoThrottleThresholdMs) {
      this.throttleFactor = Math.min(2.5, Math.max(1.2, avg / this.profile.autoThrottleThresholdMs));
    } else {
      this.throttleFactor = 1.0;
    }
  }

  private async executeEvent(ev: PlanEvent): Promise<void> {
    const start = this.now();
    switch (ev.type) {
      case 'compose': {
        const text = ev.text ?? '';
        await this.transport.compose(text, this.profile);
        this.hasActiveComposition = text.length > 0;
        break;
      }
      case 'commit': {
        const text = ev.text ?? '';
        await this.transport.commit(text, this.profile, this.hasActiveComposition);
        this.hasActiveComposition = false;
        break;
      }
      case 'cancel': {
        await this.transport.cancelComposition(this.profile);
        this.hasActiveComposition = false;
        break;
      }
      case 'key': {
        await this.transport.sendKey(ev.key ?? 'Enter', this.profile);
        break;
      }
      case 'char': {
        await this.transport.sendChar(ev.text ?? '', this.profile);
        break;
      }
      case 'format': {
        if (ev.action) {
          await this.transport.applyFormat(ev.action, this.profile);
        }
        return;
      }
    }
    this.recordRtt(Math.max(0, this.now() - start));
  }

  private async runLoop(runId: number): Promise<void> {
    if (!this.plan) return;
    const events = this.plan.events;
    this.phase = 'running';
    this.emit();

    try {
      await this.transport.prepareFocus(this.profile);
    } catch (err) {
      this.phase = 'error';
      this.errorMessage = err instanceof Error ? err.message : String(err);
      this.emit();
      return;
    }

    if (this.pauseRequested || this.stopRequested || runId !== this.loopRunId) return;

    // Anchor absolute clock at current event so drift does not accumulate
    let anchorRealMs = this.now();
    let anchorPlanMs = events[this.currentIndex]?.t ?? 0;

    while (this.currentIndex < events.length) {
      if (this.pauseRequested || this.stopRequested || runId !== this.loopRunId) return;

      const ev = events[this.currentIndex];
      const targetOffsetMs = Math.round((ev.t - anchorPlanMs) * this.throttleFactor);
      const waitMs = anchorRealMs + targetOffsetMs - this.now();

      if (waitMs > 0) {
        await this.interruptibleSleep(waitMs);
      }

      if (this.pauseRequested || this.stopRequested || runId !== this.loopRunId) return;

      const cmdPromise = this.executeEvent(ev).then(() => {
        this.currentIndex += 1;
        this.elapsedMs = ev.t;
      });
      this.inFlightCommand = cmdPromise;
      try {
        await cmdPromise;
      } catch (err) {
        this.inFlightCommand = null;
        if (this.stopRequested || runId !== this.loopRunId) return;
        const hadComp = this.hasActiveComposition;
        this.hasActiveComposition = false;
        if (hadComp) {
          await this.transport.cancelComposition(this.profile).catch(() => undefined);
        }
        // Rewind to the start of the failed unit and pause so the user can retry via Resume
        this.currentIndex = this.findResumableIndexFor(this.currentIndex);
        this.phase = 'paused';
        this.pauseReason = 'エラー発生のため一時停止（確認後に「再開」でリトライできます）';
        this.errorMessage = err instanceof Error ? err.message : String(err);
        this.emit();
        return;
      }
      this.inFlightCommand = null;

      if (this.pauseRequested || this.stopRequested || runId !== this.loopRunId) return;
      this.emit();

      // Re-anchor after format actions (which include UI waits) or throttle changes
      if ((ev.type === 'format' || this.throttleFactor > 1.05) && this.currentIndex < events.length) {
        anchorRealMs = this.now();
        anchorPlanMs = ev.t;
      }
    }

    if (runId === this.loopRunId && !this.pauseRequested && !this.stopRequested) {
      this.phase = 'completed';
      this.emit();
    }
  }
}
