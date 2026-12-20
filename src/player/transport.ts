import type { CdpProfile, FormatAction } from '../planner/schema';

export interface CdpLogEntry {
  ts: number;
  method: string;
  params: Record<string, unknown>;
  rttMs: number;
  ok: boolean;
  error?: string;
}

export interface DocsPageStatus {
  docId: string | null;
  hasTextEventTarget: boolean;
  isReadOnlyHint: boolean;
  isSuggestingHint: boolean;
}

export interface Transport {
  prepareFocus(profile: CdpProfile): Promise<void>;
  compose(text: string, profile: CdpProfile): Promise<void>;
  commit(text: string, profile: CdpProfile, hasActiveComposition: boolean): Promise<void>;
  cancelComposition(profile: CdpProfile): Promise<void>;
  sendKey(key: string, profile: CdpProfile): Promise<void>;
  sendChar(ch: string, profile: CdpProfile): Promise<void>;
  applyFormat(action: FormatAction, profile: CdpProfile): Promise<void>;
  sendUndo(): Promise<void>;
  fetchDocsExportText?(docId: string, exportUrl?: string): Promise<string>;
  checkDocsPageStatus?(): Promise<DocsPageStatus>;
  getLogs(): CdpLogEntry[];
  clearLogs(): void;
}

/**
 * In-memory mock editor transport for deterministic unit tests and dry runs.
 * Mirrors real IME composition behavior: `compose` updates the active composition buffer,
 * `commit` replaces the composition with finalized text, and `cancelComposition` clears it.
 */
export class MockEditorTransport implements Transport {
  public committedText = '';
  public composingText = '';
  public readonly appliedActions: FormatAction[] = [];
  public readonly logs: CdpLogEntry[] = [];
  public simulatedDelayMs = 0;

  private readonly historySnapshots: string[] = [''];
  private lastInputTs = 0;
  private readonly mockThresholdMs: number;

  constructor(options?: { mockThresholdMs?: number; simulatedDelayMs?: number }) {
    this.mockThresholdMs = options?.mockThresholdMs ?? 1200;
    this.simulatedDelayMs = options?.simulatedDelayMs ?? 0;
  }

  private async record(method: string, params: Record<string, unknown>, now = Date.now()) {
    if (this.simulatedDelayMs > 0) {
      await new Promise((r) => setTimeout(r, this.simulatedDelayMs));
    }
    this.logs.push({
      ts: now,
      method,
      params,
      rttMs: this.simulatedDelayMs,
      ok: true,
    });
  }

  private maybePushUndoBoundary(now: number) {
    if (this.lastInputTs > 0 && now - this.lastInputTs >= this.mockThresholdMs) {
      const currentVisible = this.committedText + this.composingText;
      if (this.historySnapshots[this.historySnapshots.length - 1] !== currentVisible) {
        this.historySnapshots.push(currentVisible);
      }
    }
    this.lastInputTs = now;
  }

  async prepareFocus(profile: CdpProfile): Promise<void> {
    await this.record('mock.prepareFocus', { focusMode: profile.focusMode });
  }

  async compose(text: string, profile: CdpProfile): Promise<void> {
    const now = Date.now();
    this.maybePushUndoBoundary(now);
    this.composingText = text;
    await this.record('Input.imeSetComposition', { text, sendKey229: profile.sendKey229 }, now);
  }

  async commit(text: string, profile: CdpProfile, hasActiveComposition: boolean): Promise<void> {
    const now = Date.now();
    this.maybePushUndoBoundary(now);
    if (profile.clearBeforeCommit && hasActiveComposition) {
      this.composingText = '';
    }
    this.composingText = '';
    this.committedText += text;
    await this.record('Input.insertText', { text }, now);
  }

  async cancelComposition(profile: CdpProfile): Promise<void> {
    this.composingText = '';
    await this.record('mock.cancelComposition', { cancelMode: profile.cancelMode });
  }

  async sendKey(key: string, profile: CdpProfile): Promise<void> {
    const now = Date.now();
    this.maybePushUndoBoundary(now);
    if (key === 'Enter') {
      this.committedText += '\n';
    } else if (key === 'Tab') {
      this.committedText += '\t';
    } else if (key === 'Backspace') {
      if (this.composingText.length > 0) {
        this.composingText = this.composingText.slice(0, -1);
      } else {
        this.committedText = this.committedText.slice(0, -1);
      }
    }
    await this.record('Input.dispatchKeyEvent', { key, enterMode: profile.enterMode }, now);
  }

  async sendChar(ch: string, profile: CdpProfile): Promise<void> {
    const now = Date.now();
    this.maybePushUndoBoundary(now);
    this.committedText += ch;
    await this.record('mock.sendChar', { ch, charMode: profile.charMode }, now);
  }

  async applyFormat(action: FormatAction, _profile: CdpProfile): Promise<void> {
    const now = Date.now();
    this.maybePushUndoBoundary(now);
    this.appliedActions.push(action);
    if (action.kind === 'insertTable') {
      // Docs places the table below the current paragraph, which ends that paragraph
      this.committedText += '\n';
    } else if (action.kind === 'tableNextCell') {
      this.committedText += action.isRowBreak ? '\n' : '\t';
    } else if (
      (action.kind === 'exitTable' || action.kind === 'listExit') &&
      action.followedByBlock
    ) {
      this.committedText += '\n';
    }
    await this.record('mock.applyFormat', { action }, now);
  }

  async sendUndo(): Promise<void> {
    if (this.historySnapshots.length > 0) {
      this.committedText = this.historySnapshots.pop() ?? '';
      this.composingText = '';
    }
    await this.record('mock.undo', {});
  }

  getVisibleText(): string {
    return this.committedText + this.composingText;
  }

  getLogs(): CdpLogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs.length = 0;
  }
}
