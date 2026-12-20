import { buildThresholdTrialPlan } from '../lab/scenarios';
import {
  CdpProfileSchema,
  DEFAULT_CDP_PROFILE,
  parseAndNormalizePlan,
  type CdpProfile,
  type TypingPlan,
} from '../planner/schema';
import { CdpTransport } from '../player/cdpTransport';
import { Player, type PlayerSnapshot } from '../player/player';
import type { DocsPageStatus } from '../player/transport';
import {
  SIDEPANEL_PORT_NAME,
  type ContentMouseDownMessage,
  type ImageAsset,
  type LabAutoCheckResult,
  type PanelToSwMessage,
  type SwStatusState,
  type SwToPanelMessage,
  type ThresholdTrialLog,
} from '../shared/protocol';

const DEBUGGER_PROTOCOL_VERSION = '1.3';
const SESSION_KEY_TAB = 'utsushi_attached_tab';

const connectedPorts = new Set<chrome.runtime.Port>();

let attachedTabId: number | null = null;
let attachedTabTitle: string | null = null;
let attachedDocId: string | null = null;
let attachedExportUrl: string | null = null;
let docsPageStatus: DocsPageStatus | null = null;
let transport: CdpTransport | null = null;
let player: Player | null = null;
let loadedPlan: TypingPlan | null = null;
let profile: CdpProfile = { ...DEFAULT_CDP_PROFILE };
let autoPauseOnBlur = true;
let busyLabOp: string | null = null;
let isDetachingIntentionally = false;
let registeredImages: ImageAsset[] = [];

const EMPTY_PLAYER_SNAPSHOT: PlayerSnapshot = {
  phase: 'idle',
  currentIndex: 0,
  totalEvents: 0,
  currentUnitId: null,
  totalUnits: 0,
  elapsedMs: 0,
  totalDurationMs: 0,
  countdownRemainingSec: 0,
  hasActiveComposition: false,
  avgRttMs: 0,
  throttleFactor: 1.0,
  pauseReason: null,
  errorMessage: null,
  warningMessage: null,
};

function parseDocsUrl(url?: string): { docId: string; exportUrl: string } | null {
  if (!url) return null;
  const m = url.match(/^(https:\/\/docs\.google\.com\/document(?:\/u\/\d+)?)\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) return null;
  return {
    docId: m[2],
    exportUrl: `${m[1]}/d/${m[2]}/export?format=txt`,
  };
}

function getSwState(): SwStatusState {
  return {
    attachedTabId,
    attachedTabTitle,
    attachedDocId,
    docsPageStatus,
    profile,
    autoPauseOnBlur,
    hasLoadedPlan: loadedPlan !== null,
    player: player ? player.getSnapshot() : EMPTY_PLAYER_SNAPSHOT,
    busyLabOp,
  };
}

function broadcast(msg: SwToPanelMessage): void {
  for (const port of connectedPorts) {
    try {
      port.postMessage(msg);
    } catch {
      connectedPorts.delete(port);
    }
  }
}

let lastBroadcastMs = 0;
let lastBroadcastPhase: string | null = null;
let broadcastTimer: ReturnType<typeof setTimeout> | null = null;

function flushBroadcastState(): void {
  if (broadcastTimer !== null) {
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
  }
  const state = getSwState();
  lastBroadcastMs = Date.now();
  lastBroadcastPhase = state.player.phase;
  broadcast({ type: 'state', state });
}

function broadcastState(immediate = false): void {
  const currentPhase = player ? player.getSnapshot().phase : 'idle';
  const phaseChanged = currentPhase !== lastBroadcastPhase;
  const elapsed = Date.now() - lastBroadcastMs;

  if (immediate || phaseChanged || currentPhase !== 'running' || elapsed >= 150) {
    flushBroadcastState();
    return;
  }

  if (broadcastTimer === null) {
    broadcastTimer = setTimeout(() => {
      flushBroadcastState();
    }, Math.max(20, 150 - elapsed));
  }
}

async function persistSessionTab(tabId: number | null, docId: string | null): Promise<void> {
  try {
    if (tabId === null) {
      await chrome.storage.session.remove(SESSION_KEY_TAB);
    } else {
      await chrome.storage.session.set({ [SESSION_KEY_TAB]: { tabId, docId } });
    }
  } catch {
    // Ignore storage session failures
  }
}

async function attachToActiveDocsTab(): Promise<void> {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab?.id) {
    throw new Error('アクティブなタブが見つかりません。Google ドキュメントのタブを開いてください。');
  }
  const parsed = parseDocsUrl(activeTab.url);
  if (!parsed) {
    throw new Error('現在のタブは Google ドキュメントではありません。Google ドキュメントを開いてから接続してください。');
  }
  const { docId, exportUrl } = parsed;

  // If already attached to the same tab, just refresh status
  if (attachedTabId === activeTab.id && transport && player) {
    attachedExportUrl = exportUrl;
    docsPageStatus = await transport.checkDocsPageStatus().catch(() => docsPageStatus);
    broadcastState();
    return;
  }

  // Detach previous tab if any
  if (attachedTabId !== null) {
    await detachDebugger();
  }

  await chrome.debugger.attach({ tabId: activeTab.id }, DEBUGGER_PROTOCOL_VERSION);

  attachedTabId = activeTab.id;
  attachedTabTitle = activeTab.title ?? 'Google ドキュメント';
  attachedDocId = docId;
  attachedExportUrl = exportUrl;
  transport = new CdpTransport(activeTab.id);
  transport.setImages(registeredImages);
  player = new Player(transport, {
    profile,
    onStateChange: () => broadcastState(),
  });

  await persistSessionTab(attachedTabId, attachedDocId);
  docsPageStatus = await transport.checkDocsPageStatus().catch(() => null);
  broadcastState();
}

async function detachDebugger(): Promise<void> {
  if (attachedTabId === null) return;
  const tabId = attachedTabId;
  isDetachingIntentionally = true;
  try {
    if (player) {
      await player.stop();
    }
    if (transport) {
      await transport.disableFocusEmulation();
    }
    await chrome.debugger.detach({ tabId }).catch(() => undefined);
  } finally {
    attachedTabId = null;
    attachedTabTitle = null;
    attachedDocId = null;
    attachedExportUrl = null;
    docsPageStatus = null;
    transport = null;
    player = null;
    busyLabOp = null;
    isDetachingIntentionally = false;
    await persistSessionTab(null, null);
    broadcastState();
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

/**
 * Fetches Docs export text with minimal request count to avoid Google Docs HTTP 429 rate limits.
 * Retries once after a pause only when `isSatisfied` indicates Docs autosave has not caught up yet.
 */
async function fetchExportOnceWithOptionalRetry(
  cdp: CdpTransport,
  docId: string,
  exportUrl: string | null | undefined,
  isSatisfied: (text: string) => boolean,
): Promise<string> {
  const first = await cdp.fetchDocsExportText(docId, exportUrl ?? undefined);
  if (isSatisfied(first)) {
    return first;
  }
  await sleep(2500);
  return await cdp.fetchDocsExportText(docId, exportUrl ?? undefined);
}

async function runLabScenario(
  scenarioId: string,
  plan: TypingPlan,
  expectedAppendedText: string,
  verifyExport: boolean,
): Promise<void> {
  if (!player || !transport || attachedTabId === null) {
    throw new Error('先に Google ドキュメントへ接続（デバッガアタッチ）してください。');
  }
  const curPhase = player.getSnapshot().phase;
  if (curPhase === 'running' || curPhase === 'countdown') {
    throw new Error('入力の再生中は検証シナリオを実行できません。先に停止してください。');
  }
  busyLabOp = scenarioId;
  broadcastState(true);

  try {
    let beforeText: string | null = null;
    if (verifyExport && attachedDocId) {
      try {
        beforeText = await transport.fetchDocsExportText(
          attachedDocId,
          attachedExportUrl ?? undefined,
        );
      } catch {
        beforeText = null;
      }
    }

    await player.start(plan, 0);

    let result: LabAutoCheckResult;
    if (verifyExport && attachedDocId && beforeText !== null) {
      try {
        await sleep(2200);
        const beforeTrim = beforeText.replace(/\n+$/, '');
        const expectedTrim = expectedAppendedText.replace(/\n+$/, '');
        const afterText = await fetchExportOnceWithOptionalRetry(
          transport,
          attachedDocId,
          attachedExportUrl,
          (txt) => {
            const trimmed = txt.replace(/\n+$/, '');
            return trimmed.endsWith(expectedTrim) && trimmed.length >= beforeTrim.length;
          },
        );
        // Google Docs export often appends a trailing newline; compare normalized trimmed delta
        const afterTrim = afterText.replace(/\n+$/, '');
        const matched =
          afterTrim.endsWith(expectedTrim) &&
          afterTrim.length >= beforeTrim.length;

        result = {
          scenarioId,
          autoCheck: matched ? 'pass' : 'fail',
          detail: matched
            ? `export 自動照合 OK（末尾に「${expectedTrim}」を確認）`
            : `export 自動照合 NG（期待末尾: 「${expectedTrim}」、実際末尾: 「${afterTrim.slice(-Math.max(20, expectedTrim.length + 5))}」）`,
          diffTail: afterTrim.slice(-40),
        };
      } catch (err) {
        result = {
          scenarioId,
          autoCheck: 'skipped',
          detail: `export 取得失敗（手動確認してください）: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    } else {
      result = {
        scenarioId,
        autoCheck: 'skipped',
        detail: 'export 自動照合スキップ（目視で OK / NG を記録してください）',
      };
    }

    broadcast({ type: 'labResult', result });
  } finally {
    busyLabOp = null;
    broadcastState();
  }
}

/**
 * Automated binary search for Google Docs undo threshold T using independent trials
 * (`prefix` -> `gapMs` -> `suffix` -> wait -> Ctrl+Z -> Docs export verification).
 */
async function measureThresholdAuto(minMs: number, maxMs: number, steps: number): Promise<void> {
  if (!player || !transport || attachedTabId === null || !attachedDocId) {
    throw new Error('先に Google ドキュメントへ接続（デバッガアタッチ）してください。');
  }
  const curPhase = player.getSnapshot().phase;
  if (curPhase === 'running' || curPhase === 'countdown') {
    throw new Error('入力の再生中は自動測定を実行できません。先に停止してください。');
  }
  busyLabOp = 'measureThresholdAuto';
  broadcastState(true);

  const trials: ThresholdTrialLog[] = [];
  let low = Math.max(200, minMs);
  let high = Math.max(low + 200, maxMs);
  const maxSteps = Math.min(10, Math.max(1, Math.floor(steps) || 1));

  try {
    for (let i = 1; i <= maxSteps; i++) {
      if (!player || !transport || !attachedDocId) break;
      const mid = Math.round((low + high) / 2);
      const { plan, prefix, suffix } = buildThresholdTrialPlan(mid, i);

      // Ensure separation from previous trial (and keep export requests well below 429 rate limits)
      await sleep(i === 1 ? 1500 : 3500);
      await player.start(plan, 0);
      if (player.getSnapshot().phase !== 'completed') {
        throw new Error('測定が中断されました。');
      }

      // Wait for Docs to settle, then send 1 Undo (Ctrl+Z)
      await sleep(1200);
      await transport.sendUndo();
      // Wait for Google Docs autosave before making a single export fetch
      await sleep(2600);

      const textAfterUndo = await fetchExportOnceWithOptionalRetry(
        transport,
        attachedDocId,
        attachedExportUrl,
        (txt) => !txt.includes(suffix),
      );
      const hasPrefix = textAfterUndo.includes(prefix);
      const hasSuffix = textAfterUndo.includes(suffix);

      if (hasPrefix && !hasSuffix) {
        // Undo removed only suffix -> gapMs >= T
        trials.push({
          gapMs: mid,
          splitDetected: true,
          detail: `${mid}ms: 「${suffix}」のみ消去、「${prefix}」残存 → T ≤ ${mid}ms`,
        });
        high = mid;
      } else if (!hasPrefix && !hasSuffix) {
        // Undo removed both -> gapMs < T
        trials.push({
          gapMs: mid,
          splitDetected: false,
          detail: `${mid}ms: 「${prefix}${suffix}」まとめて消去 → T > ${mid}ms`,
        });
        low = mid;
      } else {
        trials.push({
          gapMs: mid,
          splitDetected: null,
          detail: `${mid}ms: 判定不能（prefix=${hasPrefix}, suffix=${hasSuffix}）`,
        });
      }

      // Undo once more if prefix remained so document stays cleaner
      if (hasPrefix) {
        await transport.sendUndo();
        await sleep(500);
      }

      if (high - low <= 100) break;
    }

    const estimated = Math.round((low + high) / 2);
    broadcast({
      type: 'thresholdResult',
      result: { ok: true, estimatedThresholdMs: estimated, trials },
    });
  } catch (err) {
    const hasNarrowed =
      trials.some((t) => t.splitDetected === true) &&
      trials.some((t) => t.splitDetected === false);
    broadcast({
      type: 'thresholdResult',
      result: {
        ok: false,
        estimatedThresholdMs: hasNarrowed ? Math.round((low + high) / 2) : null,
        trials,
        error: err instanceof Error ? err.message : String(err),
      },
    });
  } finally {
    busyLabOp = null;
    broadcastState();
  }
}

async function handlePanelMessage(msg: PanelToSwMessage, port: chrome.runtime.Port): Promise<void> {
  try {
    switch (msg.type) {
      case 'getState':
        port.postMessage({ type: 'state', state: getSwState() } satisfies SwToPanelMessage);
        break;
      case 'attachActiveDocsTab':
        await attachToActiveDocsTab();
        break;
      case 'detach':
        await detachDebugger();
        break;
      case 'setProfile':
        profile = CdpProfileSchema.parse(msg.profile);
        player?.setProfile(profile);
        broadcastState();
        break;
      case 'setAutoPauseOnBlur':
        autoPauseOnBlur = msg.enabled;
        broadcastState();
        break;
      case 'setImages':
        registeredImages = msg.images;
        transport?.setImages(registeredImages);
        break;
      case 'loadPlan':
        loadedPlan = parseAndNormalizePlan(msg.plan);
        broadcastState();
        break;
      case 'start': {
        if (!player || attachedTabId === null) {
          throw new Error('先に「Docsタブに接続」を実行してください。');
        }
        const planToRun = msg.plan ? parseAndNormalizePlan(msg.plan) : loadedPlan;
        if (!planToRun) {
          throw new Error('実行する入力計画がありません。先に計画を作成してください。');
        }
        loadedPlan = planToRun;
        void player.start(planToRun, msg.countdownSeconds ?? 3);
        break;
      }
      case 'pause':
        await player?.pause('サイドパネルから一時停止');
        break;
      case 'resume':
        if (!player || attachedTabId === null) {
          throw new Error('Google ドキュメントへ接続されていません。先に接続してください。');
        }
        void player.resume();
        break;
      case 'stop':
        await player?.stop();
        break;
      case 'runLabScenario':
        // Long-running: do not await (keeps the port responsive), but surface failures to the panel
        runLabScenario(
          msg.scenarioId,
          parseAndNormalizePlan(msg.plan),
          msg.expectedAppendedText,
          msg.verifyExport,
        ).catch((err) => reportPanelError(err, port));
        break;
      case 'measureThresholdAuto':
        measureThresholdAuto(msg.minMs, msg.maxMs, msg.steps).catch((err) =>
          reportPanelError(err, port),
        );
        break;
      case 'requestLogs':
        port.postMessage({
          type: 'logs',
          logs: transport ? transport.getLogs() : [],
        } satisfies SwToPanelMessage);
        break;
      case 'clearLogs':
        transport?.clearLogs();
        port.postMessage({ type: 'logs', logs: [] } satisfies SwToPanelMessage);
        break;
    }
  } catch (err) {
    reportPanelError(err, port);
  }
}

function reportPanelError(err: unknown, port: chrome.runtime.Port): void {
  const message = err instanceof Error ? err.message : String(err);
  try {
    port.postMessage({ type: 'error', message } satisfies SwToPanelMessage);
  } catch {
    // Port already disconnected (panel closed)
  }
  broadcastState();
}

// --- Top-level synchronous MV3 listener registrations ---

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => undefined);

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== SIDEPANEL_PORT_NAME) return;
  connectedPorts.add(port);
  port.postMessage({ type: 'state', state: getSwState() } satisfies SwToPanelMessage);

  port.onMessage.addListener((msg: PanelToSwMessage) => {
    void handlePanelMessage(msg, port);
  });

  port.onDisconnect.addListener(() => {
    connectedPorts.delete(port);
    // If all UI panels closed while running, safely cancel composition and pause/stop so nothing leaks
    if (connectedPorts.size === 0 && player) {
      const phase = player.getSnapshot().phase;
      if (phase === 'running' || phase === 'countdown') {
        void player.pause('サイドパネルが閉じられたため自動一時停止');
      }
    }
  });
});

chrome.runtime.onMessage.addListener((msg: ContentMouseDownMessage, sender) => {
  if (msg?.type !== 'utsushi:user_mousedown') return;
  if (sender.tab?.id !== attachedTabId || !player) return;
  if (transport?.isSyntheticMouseActive()) return;
  const phase = player.getSnapshot().phase;
  if (phase === 'running') {
    void player.pause('ドキュメントへのクリックを検知したため自動一時停止');
  }
});

chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId !== attachedTabId) return;
  if (isDetachingIntentionally) return;

  player?.handleUnexpectedDetach(reason);
  attachedTabId = null;
  attachedTabTitle = null;
  attachedDocId = null;
  attachedExportUrl = null;
  docsPageStatus = null;
  transport = null;
  busyLabOp = null;
  void persistSessionTab(null, null);
  broadcastState();
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId !== attachedTabId) return;
  player?.handleUnexpectedDetach('対象タブが閉じられました');
  attachedTabId = null;
  attachedTabTitle = null;
  attachedDocId = null;
  attachedExportUrl = null;
  docsPageStatus = null;
  transport = null;
  busyLabOp = null;
  void persistSessionTab(null, null);
  broadcastState();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tabId !== attachedTabId) return;
  if (changeInfo.title) {
    attachedTabTitle = changeInfo.title;
    broadcastState();
  }
  if (changeInfo.url) {
    // Only stop if Document ID actually changed; ignore #heading= hash navigation
    const nextParsed = parseDocsUrl(changeInfo.url);
    if (nextParsed?.docId !== attachedDocId) {
      void detachDebugger();
    } else if (nextParsed) {
      attachedExportUrl = nextParsed.exportUrl;
    }
  }
  if (tab.url && !attachedDocId) {
    const parsed = parseDocsUrl(tab.url);
    attachedDocId = parsed?.docId ?? null;
    attachedExportUrl = parsed?.exportUrl ?? null;
  }
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  if (!autoPauseOnBlur || attachedTabId === null || !player) return;
  if (activeInfo.tabId === attachedTabId) return;
  const phase = player.getSnapshot().phase;
  if (phase === 'running' || phase === 'countdown') {
    void player.pause('別のタブに切り替わったため自動一時停止');
  }
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-start-pause') {
    if (!player || attachedTabId === null) return;
    const phase = player.getSnapshot().phase;
    if (phase === 'running' || phase === 'countdown') {
      void player.pause('ショートカットで一時停止');
    } else if (phase === 'paused') {
      void player.resume();
    } else if (phase === 'idle' && loadedPlan) {
      // Only auto-start from idle so pressing the shortcut after completion never double-types the doc
      void player.start(loadedPlan, 0);
    }
  } else if (command === 'stop-playback') {
    if (player) {
      void player.stop('ショートカットで停止しました');
    }
  }
});
