import type { SeededRng } from './rng';
import type { PauseCategory, PlannerSettings, SpeedPreset } from './schema';

const PRESET_MEDIAN_MS: Record<SpeedPreset, number> = {
  slow: 280,
  normal: 160,
  fast: 105,
  turbo: 35,
};

function getEffectiveSpeed(settings: PlannerSettings): number {
  const presetRatio = PRESET_MEDIAN_MS.normal / PRESET_MEDIAN_MS[settings.preset];
  return settings.speedMultiplier * presetRatio;
}

export interface TimingBounds {
  intraMaxMs: number;
  undoMinMs: number;
  baseMedianMs: number;
}

export function getTimingBounds(settings: PlannerSettings): TimingBounds {
  const intraMaxMs = Math.max(40, Math.floor(settings.thresholdMs * settings.intraMaxRatio));
  const undoMinMs = Math.ceil(settings.thresholdMs * settings.boundaryMinRatio);
  const baseMedianMs = Math.max(
    18,
    Math.round(PRESET_MEDIAN_MS[settings.preset] / settings.speedMultiplier),
  );
  return { intraMaxMs, undoMinMs, baseMedianMs };
}

export function getTimingWarnings(settings: PlannerSettings): string[] {
  const { intraMaxMs, baseMedianMs } = getTimingBounds(settings);
  const warnings: string[] = [];
  if (baseMedianMs > intraMaxMs) {
    warnings.push(
      `基本打鍵間隔（中央値 ${baseMedianMs}ms）が非区切り上限（${intraMaxMs}ms = T×${settings.intraMaxRatio}）を超えています。速度を上げるか、区切り時間 T を見直してください。`,
    );
  }
  return warnings;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Samples a single intra-unit keystroke interval using log-normal distribution,
 * strictly clamped below `intraMaxMs` so undo never splits mid-word.
 */
export function sampleKeystrokeDt(rng: SeededRng, settings: PlannerSettings): number {
  const { intraMaxMs, baseMedianMs } = getTimingBounds(settings);
  const minMs = Math.min(35, Math.max(15, Math.round(baseMedianMs * 0.45)), intraMaxMs);
  const raw = rng.logNormal(baseMedianMs, 0.35);
  return clamp(raw, minMs, Math.min(intraMaxMs, 800));
}

/**
 * Samples the short pause before hitting Space to convert hiragana -> kanji/katakana.
 */
export function samplePreConvertDt(rng: SeededRng, settings: PlannerSettings): number {
  const { intraMaxMs, baseMedianMs } = getTimingBounds(settings);
  const minMs = Math.min(45, Math.max(16, Math.round(baseMedianMs * 0.5)), intraMaxMs);
  const raw = rng.range(80, 220) / getEffectiveSpeed(settings);
  return clamp(raw, minMs, intraMaxMs);
}

/**
 * Samples the confirmation pause before committing conversion (Enter).
 */
export function sampleConfirmDt(rng: SeededRng, settings: PlannerSettings, surfaceLength: number): number {
  const { intraMaxMs, baseMedianMs } = getTimingBounds(settings);
  const minMs = Math.min(60, Math.max(20, Math.round(baseMedianMs * 0.65)), intraMaxMs);
  const extra = Math.min(140, surfaceLength * 18);
  const raw = (rng.range(110, 280) + extra) / getEffectiveSpeed(settings);
  return clamp(raw, minMs, intraMaxMs);
}

export type BoundaryKind =
  | 'unit'
  | 'modeSwitch'
  | 'comma'
  | 'sentence'
  | 'paragraph';

/**
 * Determines whether a boundary after a unit should force an undo break based on `settings.undoUnit`.
 */
export function isUndoBoundary(kind: BoundaryKind, settings: PlannerSettings): boolean {
  if (kind === 'paragraph') return true;
  if (settings.undoUnit === 'unit') {
    return true;
  }
  if (settings.undoUnit === 'comma') {
    return kind === 'comma' || kind === 'sentence';
  }
  // 'sentence'
  return kind === 'sentence';
}

/**
 * Samples a boundary pause between units with strict bidirectional clamping around T:
 * - Non-undo boundaries are ALWAYS <= T * intraMaxRatio
 * - Undo boundaries are ALWAYS >= T * boundaryMinRatio
 */
export function sampleBoundaryPause(
  rng: SeededRng,
  kind: BoundaryKind,
  settings: PlannerSettings,
): { dt: number; pause: PauseCategory } {
  const { intraMaxMs, undoMinMs, baseMedianMs } = getTimingBounds(settings);
  const forceUndo = isUndoBoundary(kind, settings);

  let rawMin: number;
  let rawMax: number;

  switch (kind) {
    case 'paragraph':
      rawMin = 2200;
      rawMax = 3800;
      break;
    case 'sentence':
      rawMin = 950;
      rawMax = 2400;
      break;
    case 'comma':
      rawMin = 320;
      rawMax = 850;
      break;
    case 'modeSwitch':
      rawMin = 140;
      rawMax = 320;
      break;
    case 'unit':
    default:
      rawMin = 60;
      rawMax = 260;
      break;
  }

  const speed = getEffectiveSpeed(settings);
  const scaledMin = rawMin / speed;
  const scaledMax = rawMax / speed;
  const raw = rng.range(scaledMin, scaledMax);

  if (forceUndo) {
    const upper = Math.max(undoMinMs + 600, Math.round(scaledMax));
    return {
      dt: clamp(raw, undoMinMs, upper),
      pause: 'undoBoundary',
    };
  }

  const floorMs = Math.min(30, Math.max(15, Math.round(baseMedianMs * 0.45)), intraMaxMs);
  const lower = Math.min(Math.round(scaledMin), intraMaxMs);
  return {
    dt: clamp(raw, Math.max(floorMs, lower), intraMaxMs),
    pause: 'boundary',
  };
}
