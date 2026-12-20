import type { TokenizerAdapter } from '../dict/types';
import { buildUnits } from './bunsetsu';
import { simulateCompositionSteps } from './imeMachine';
import { normalizeLineEndings, splitGraphemes } from './normalize';
import { deriveUnitSeed, hashTextHex, SeededRng } from './rng';
import { readingToRomajiSteps } from './romaji';
import {
  PLANNER_VERSION,
  PlannerSettingsSchema,
  SCHEMA_VERSION,
  type FormatAction,
  type PauseCategory,
  type PlanEvent,
  type PlannerSettings,
  type PlanUnit,
  type TypingPlan,
} from './schema';
import {
  sampleBoundaryPause,
  sampleConfirmDt,
  sampleKeystrokeDt,
  samplePreConvertDt,
  type BoundaryKind,
} from './timing';

const SENTENCE_END_PUNCT = new Set(['。', '！', '？', '!', '?', '．']);
const COMMA_PUNCT = new Set(['、', '，', ',']);

function classifyBoundaryAfter(prev: PlanUnit, next: PlanUnit): BoundaryKind {
  if (prev.kind === 'newline') {
    // Pressing Enter twice for a blank line happens quickly; pause after the final newline.
    if (next.kind === 'newline') {
      return 'unit';
    }
    return 'paragraph';
  }
  if (
    prev.kind === 'format' &&
    (prev.action?.kind === 'exitTable' || prev.action?.kind === 'listExit')
  ) {
    return 'paragraph';
  }
  if (next.kind === 'format') {
    if (next.action?.kind === 'insertTable' || next.action?.kind === 'listStart') {
      return 'paragraph';
    }
    if (next.action?.kind === 'insertImage') {
      return prev.kind === 'format' && prev.action?.kind === 'textAlign' ? 'unit' : 'paragraph';
    }
    if (
      next.action?.kind === 'tableNextCell' ||
      next.action?.kind === 'bold' ||
      next.action?.kind === 'exitTable' ||
      next.action?.kind === 'textAlign' ||
      next.action?.kind === 'cellBgColor' ||
      next.action?.kind === 'inlineFormat' ||
      next.action?.kind === 'highlightColor' ||
      next.action?.kind === 'fontSize' ||
      next.action?.kind === 'listIndent' ||
      next.action?.kind === 'listExit' ||
      next.action?.kind === 'insertLink' ||
      next.action?.kind === 'addComment'
    ) {
      return 'unit';
    }
    return 'modeSwitch';
  }
  if (prev.kind === 'format') {
    return 'unit';
  }
  if (SENTENCE_END_PUNCT.has(prev.surface) || SENTENCE_END_PUNCT.has(prev.surface.slice(-1))) {
    return 'sentence';
  }
  if (COMMA_PUNCT.has(prev.surface) || COMMA_PUNCT.has(prev.surface.slice(-1))) {
    return 'comma';
  }
  const prevIsDirect = prev.kind === 'direct';
  const nextIsDirect = next.kind === 'direct';
  if (prevIsDirect !== nextIsDirect) {
    return 'modeSwitch';
  }
  return 'unit';
}

/**
 * Generates atomic PlanEvents from already-built PlanUnits.
 * Uses `deriveUnitSeed(seed, unit.id)` so editing one unit's reading never alters
 * timings of any other unit.
 */
export function buildPlanFromUnits(
  rawText: string,
  units: PlanUnit[],
  rawSettings?: Partial<PlannerSettings>,
): TypingPlan {
  const settings = PlannerSettingsSchema.parse(rawSettings ?? {});
  const normalized = normalizeLineEndings(rawText);
  const events: PlanEvent[] = [];
  let cumulativeMs = 0;

  const pushEvent = (
    dt: number,
    unitId: number,
    type: PlanEvent['type'],
    pause: PauseCategory,
    extra: { text?: string; key?: string; action?: FormatAction; resumable?: boolean } = {},
  ) => {
    const safeDt = events.length === 0 ? 0 : Math.max(0, Math.round(dt));
    cumulativeMs += safeDt;
    events.push({
      t: cumulativeMs,
      dt: safeDt,
      unitId,
      type,
      pause,
      ...extra,
    });
  };

  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const prevUnit = i > 0 ? units[i - 1] : undefined;
    const rng = new SeededRng(deriveUnitSeed(settings.seed, unit.id));

    // Pause before the first event of this unit
    let entryDt = 0;
    let entryPause: PauseCategory = 'intra';
    if (prevUnit) {
      const boundaryKind = classifyBoundaryAfter(prevUnit, unit);
      const sampled = sampleBoundaryPause(rng, boundaryKind, settings);
      entryDt = sampled.dt;
      entryPause = sampled.pause;
    }

    if (unit.kind === 'format' && unit.action) {
      pushEvent(entryDt, unit.id, 'format', entryPause, {
        action: unit.action,
        resumable: true,
      });
      continue;
    }

    if (unit.kind === 'newline') {
      pushEvent(entryDt, unit.id, 'key', entryPause, {
        key: 'Enter',
        resumable: true,
      });
      continue;
    }

    if (unit.kind === 'space') {
      const graphemes = splitGraphemes(unit.expected);
      graphemes.forEach((g, idx) => {
        const dt = idx === 0 ? entryDt : sampleKeystrokeDt(rng, settings);
        const pause: PauseCategory = idx === 0 ? entryPause : 'intra';
        const resumable = idx === 0 ? true : undefined;
        if (g === '\t') {
          pushEvent(dt, unit.id, 'key', pause, { key: 'Tab', resumable });
        } else if (g === ' ') {
          pushEvent(dt, unit.id, 'char', pause, { text: ' ', resumable });
        } else {
          // Fullwidth space (\u3000) -> commit directly
          pushEvent(dt, unit.id, 'commit', pause, { text: g, resumable });
        }
      });
      continue;
    }

    if (unit.kind === 'direct') {
      const graphemes = splitGraphemes(unit.expected);
      graphemes.forEach((g, idx) => {
        const dt = idx === 0 ? entryDt : sampleKeystrokeDt(rng, settings);
        const pause: PauseCategory = idx === 0 ? entryPause : 'intra';
        pushEvent(dt, unit.id, 'char', pause, {
          text: g,
          resumable: idx === 0 ? true : undefined,
        });
      });
      continue;
    }

    if (unit.kind === 'fallback' || !unit.reading) {
      pushEvent(entryDt, unit.id, 'commit', entryPause, {
        text: unit.expected,
        resumable: true,
      });
      continue;
    }

    // IME or IME-punctuation unit: romaji -> incremental composition -> optional conversion -> commit
    const romajiSteps = readingToRomajiSteps(unit.reading, settings.romajiStyle);
    const snapshots = simulateCompositionSteps(romajiSteps, settings.pendingLatinDisplay);

    if (snapshots.length === 0) {
      pushEvent(entryDt, unit.id, 'commit', entryPause, {
        text: unit.expected,
        resumable: true,
      });
      continue;
    }

    snapshots.forEach((snap, idx) => {
      const dt = idx === 0 ? entryDt : sampleKeystrokeDt(rng, settings);
      const pause: PauseCategory = idx === 0 ? entryPause : 'intra';
      pushEvent(dt, unit.id, 'compose', pause, {
        text: snap,
        resumable: idx === 0 ? true : undefined,
      });
    });

    const lastSnap = snapshots[snapshots.length - 1];
    // If converted text differs from reading (kanji / katakana), simulate Space conversion step
    if (lastSnap !== unit.expected) {
      pushEvent(samplePreConvertDt(rng, settings), unit.id, 'compose', 'intra', {
        text: unit.expected,
      });
      pushEvent(sampleConfirmDt(rng, settings, unit.expected.length), unit.id, 'commit', 'intra', {
        text: unit.expected,
      });
    } else {
      // Pure hiragana or IME punctuation: short Enter confirmation without conversion step
      pushEvent(samplePreConvertDt(rng, settings), unit.id, 'commit', 'intra', {
        text: unit.expected,
      });
    }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    plannerVersion: PLANNER_VERSION,
    sourceHash: hashTextHex(normalized),
    settings,
    totalDurationMs: cumulativeMs,
    units,
    events,
  };
}

/**
 * Full pipeline: normalizes text, tokenizes with kuromoji, builds bunsetsu units, and schedules events.
 */
export function buildPlan(
  rawText: string,
  tokenizer: TokenizerAdapter,
  rawSettings?: Partial<PlannerSettings>,
  readingOverrides?: Record<number, string>,
): TypingPlan {
  const settings = PlannerSettingsSchema.parse(rawSettings ?? {});
  const units = buildUnits(rawText, tokenizer, settings, readingOverrides);
  return buildPlanFromUnits(rawText, units, settings);
}

/**
 * Reconstructs the expected committed text produced by a TypingPlan's events.
 * Useful as a core invariant check in tests and preview verification.
 */
export function reconstructTextFromEvents(events: PlanEvent[]): string {
  let out = '';
  for (const ev of events) {
    if (ev.type === 'commit' || ev.type === 'char') {
      out += ev.text ?? '';
    } else if (ev.type === 'key') {
      if (ev.key === 'Enter') out += '\n';
      else if (ev.key === 'Tab') out += '\t';
    } else if (ev.type === 'format' && ev.action) {
      if (ev.action.kind === 'insertTable') {
        // Docs places the table below the current paragraph, which ends that paragraph
        out += '\n';
      } else if (ev.action.kind === 'tableNextCell') {
        out += ev.action.isRowBreak ? '\n' : '\t';
      } else if (
        (ev.action.kind === 'exitTable' || ev.action.kind === 'listExit') &&
        ev.action.followedByBlock
      ) {
        out += '\n';
      }
    }
  }
  return out;
}
