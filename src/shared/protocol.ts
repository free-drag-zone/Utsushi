import type { CdpProfile, TypingPlan } from '../planner/schema';
import type { PlayerSnapshot } from '../player/player';
import type { CdpLogEntry, DocsPageStatus } from '../player/transport';

export const SIDEPANEL_PORT_NAME = 'utsushi-sidepanel';

export interface ImageAsset {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface SwStatusState {
  attachedTabId: number | null;
  attachedTabTitle: string | null;
  attachedDocId: string | null;
  docsPageStatus: DocsPageStatus | null;
  profile: CdpProfile;
  autoPauseOnBlur: boolean;
  hasLoadedPlan: boolean;
  player: PlayerSnapshot;
  busyLabOp: string | null;
}

export interface LabAutoCheckResult {
  scenarioId: string;
  autoCheck: 'pass' | 'fail' | 'skipped';
  detail: string;
  diffTail?: string;
}

export interface ThresholdTrialLog {
  gapMs: number;
  splitDetected: boolean | null;
  detail: string;
}

export interface ThresholdMeasureResult {
  ok: boolean;
  estimatedThresholdMs: number | null;
  trials: ThresholdTrialLog[];
  error?: string;
}

export type PanelToSwMessage =
  | { type: 'getState' }
  | { type: 'attachActiveDocsTab' }
  | { type: 'detach' }
  | { type: 'setProfile'; profile: CdpProfile }
  | { type: 'setAutoPauseOnBlur'; enabled: boolean }
  | { type: 'setImages'; images: ImageAsset[] }
  | { type: 'loadPlan'; plan: TypingPlan }
  | { type: 'start'; plan?: TypingPlan; countdownSeconds?: number }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'stop' }
  | { type: 'runLabScenario'; scenarioId: string; plan: TypingPlan; expectedAppendedText: string; verifyExport: boolean }
  | { type: 'measureThresholdAuto'; minMs: number; maxMs: number; steps: number }
  | { type: 'requestLogs' }
  | { type: 'clearLogs' };

export type SwToPanelMessage =
  | { type: 'state'; state: SwStatusState }
  | { type: 'labResult'; result: LabAutoCheckResult }
  | { type: 'thresholdResult'; result: ThresholdMeasureResult }
  | { type: 'logs'; logs: CdpLogEntry[] }
  | { type: 'error'; message: string };

export interface ContentMouseDownMessage {
  type: 'utsushi:user_mousedown';
}
