import { hashTextHex } from '../planner/rng';
import {
  DEFAULT_PLANNER_SETTINGS,
  PLANNER_VERSION,
  SCHEMA_VERSION,
  type PlanEvent,
  type PlanUnit,
  type TypingPlan,
} from '../planner/schema';

export interface LabScenario {
  id: string;
  title: string;
  description: string;
  expectedResult: string;
  /** Expected appended plain text (for automated Docs export verification). */
  expectedAppendedText: string;
  /** Whether user should press Ctrl+Z manually to verify undo granularity/hiragana behavior. */
  manualUndoCheck?: string;
  plan: TypingPlan;
}

function makePlan(units: PlanUnit[], rawEvents: Omit<PlanEvent, 't'>[]): TypingPlan {
  let cumulative = 0;
  const events: PlanEvent[] = rawEvents.map((ev, idx) => {
    const dt = idx === 0 ? ev.dt : Math.max(0, ev.dt);
    cumulative += dt;
    return { ...ev, dt, t: cumulative };
  });
  const text = units.map((u) => u.expected).join('');
  return {
    schemaVersion: SCHEMA_VERSION,
    plannerVersion: PLANNER_VERSION,
    sourceHash: hashTextHex(text),
    settings: { ...DEFAULT_PLANNER_SETTINGS },
    totalDurationMs: cumulative,
    units,
    events,
  };
}

/**
 * Stage 0 verification scenarios expressed as standard TypingPlans
 * so they execute through the exact same Player + CdpTransport pipeline as Stage 1.
 */
export function buildLabScenarios(): LabScenario[] {
  // Scenario 1: Basic IME composition + conversion + commit ("わたし" -> "私")
  const s1Plan = makePlan(
    [{ id: 0, surface: '私', expected: '私', reading: 'わたし', readingSource: 'user', needsReview: false, kind: 'ime' }],
    [
      { dt: 0, unitId: 0, type: 'compose', text: 'w', pause: 'intra', resumable: true },
      { dt: 220, unitId: 0, type: 'compose', text: 'わ', pause: 'intra' },
      { dt: 220, unitId: 0, type: 'compose', text: 'わt', pause: 'intra' },
      { dt: 220, unitId: 0, type: 'compose', text: 'わた', pause: 'intra' },
      { dt: 220, unitId: 0, type: 'compose', text: 'わたs', pause: 'intra' },
      { dt: 220, unitId: 0, type: 'compose', text: 'わたし', pause: 'intra' },
      { dt: 300, unitId: 0, type: 'compose', text: '私', pause: 'intra' },
      { dt: 350, unitId: 0, type: 'commit', text: '私', pause: 'intra' },
    ],
  );

  // Scenario 2: Composition cancellation (cancel "てすと" -> commit "確定" without leaking "てすと")
  const s2Plan = makePlan(
    [{ id: 0, surface: '確定', expected: '確定', reading: 'かくてい', readingSource: 'user', needsReview: false, kind: 'ime' }],
    [
      { dt: 0, unitId: 0, type: 'compose', text: 'て', pause: 'intra', resumable: true },
      { dt: 200, unitId: 0, type: 'compose', text: 'てす', pause: 'intra' },
      { dt: 200, unitId: 0, type: 'compose', text: 'てすと', pause: 'intra' },
      { dt: 500, unitId: 0, type: 'cancel', pause: 'intra' },
      { dt: 400, unitId: 0, type: 'compose', text: 'かくてい', pause: 'intra' },
      { dt: 250, unitId: 0, type: 'compose', text: '確定', pause: 'intra' },
      { dt: 250, unitId: 0, type: 'commit', text: '確定', pause: 'intra' },
    ],
  );

  // Scenario 3: Enter newline (verify no double newline) + direct ASCII
  const s3Plan = makePlan(
    [
      { id: 0, surface: '1行目', expected: '1行目', reading: '1ぎょうめ', readingSource: 'user', needsReview: false, kind: 'ime' },
      { id: 1, surface: '\n', expected: '\n', reading: '', readingSource: 'none', needsReview: false, kind: 'newline' },
      { id: 2, surface: 'Docs', expected: 'Docs', reading: '', readingSource: 'none', needsReview: false, kind: 'direct' },
    ],
    [
      { dt: 0, unitId: 0, type: 'commit', text: '1行目', pause: 'intra', resumable: true },
      { dt: 300, unitId: 1, type: 'key', key: 'Enter', pause: 'boundary', resumable: true },
      { dt: 300, unitId: 2, type: 'char', text: 'D', pause: 'boundary', resumable: true },
      { dt: 180, unitId: 2, type: 'char', text: 'o', pause: 'intra' },
      { dt: 180, unitId: 2, type: 'char', text: 'c', pause: 'intra' },
      { dt: 180, unitId: 2, type: 'char', text: 's', pause: 'intra' },
    ],
  );

  // Scenario 4: Mid-composition long pause -> check if Undo returns to hiragana ("わた")
  const s4Plan = makePlan(
    [{ id: 0, surface: '私', expected: '私', reading: 'わたし', readingSource: 'user', needsReview: false, kind: 'ime' }],
    [
      { dt: 0, unitId: 0, type: 'compose', text: 'わ', pause: 'intra', resumable: true },
      { dt: 200, unitId: 0, type: 'compose', text: 'わた', pause: 'intra' },
      // 2.5s pause mid-composition to cross Docs undo threshold T
      { dt: 2500, unitId: 0, type: 'compose', text: 'わたし', pause: 'undoBoundary' },
      { dt: 250, unitId: 0, type: 'compose', text: '私', pause: 'intra' },
      { dt: 250, unitId: 0, type: 'commit', text: '私', pause: 'intra' },
    ],
  );

  // Scenario 5: Two sentences separated by 2.5s pause -> Undo should erase only sentence 2
  const s5Plan = makePlan(
    [
      { id: 0, surface: '最初の文。', expected: '最初の文。', reading: 'さいしょのぶん。', readingSource: 'user', needsReview: false, kind: 'ime' },
      { id: 1, surface: '次の文。', expected: '次の文。', reading: 'つぎのぶん。', readingSource: 'user', needsReview: false, kind: 'ime' },
    ],
    [
      { dt: 0, unitId: 0, type: 'compose', text: 'さいしょのぶん。', pause: 'intra', resumable: true },
      { dt: 250, unitId: 0, type: 'compose', text: '最初の文。', pause: 'intra' },
      { dt: 250, unitId: 0, type: 'commit', text: '最初の文。', pause: 'intra' },
      { dt: 2500, unitId: 1, type: 'compose', text: 'つぎのぶん。', pause: 'undoBoundary', resumable: true },
      { dt: 250, unitId: 1, type: 'compose', text: '次の文。', pause: 'intra' },
      { dt: 250, unitId: 1, type: 'commit', text: '次の文。', pause: 'intra' },
    ],
  );

  return [
    {
      id: 'S1_ime_basic',
      title: 'S1: IME 変換・確定（わたし → 私）',
      description: 'imeSetComposition の逐次更新と insertText 確定が Docs で正しく置き換わるか確認します。',
      expectedResult: '下線付きで「w→わ→わt→わた→わたs→わたし→私」と表示され、重複なく「私」だけが残る。',
      expectedAppendedText: '私',
      plan: s1Plan,
    },
    {
      id: 'S2_cancel_comp',
      title: 'S2: 変換キャンセル（てすと破棄 → 確定）',
      description: '変換中の「てすと」を cancel した後に「確定」を打ち、破棄した文字が混入しないか確認します。',
      expectedResult: '「てすと」が綺麗に消え、本文には「確定」のみが残る。',
      expectedAppendedText: '確定',
      plan: s2Plan,
    },
    {
      id: 'S3_enter_ascii',
      title: 'S3: Enter 改行 + 直接英字入力',
      description: 'Enter が二重改行にならず、大文字含む ASCII（Docs）が正しく入力されるか確認します。',
      expectedResult: '「1行目」の直後に1回だけ改行され、次行に「Docs」が入る。',
      expectedAppendedText: '1行目\nDocs',
      plan: s3Plan,
    },
    {
      id: 'S4_hiragana_undo',
      title: 'S4: 変換中の休止 → Undo でひらがなに戻るか',
      description: '「わた」の後に 2.5 秒休止してから「し → 私」と確定します。',
      expectedResult: '確定後に Ctrl+Z を 1 回押すと「わた」に戻る。',
      expectedAppendedText: '私',
      manualUndoCheck: '完了後に Ctrl+Z を 1 回押し、「私」が「わた」に戻るか確認してください。',
      plan: s4Plan,
    },
    {
      id: 'S5_sentence_undo',
      title: 'S5: 文間 2.5 秒休止 → Undo が文単位で区切れるか',
      description: '「最初の文。」と「次の文。」の間に 2.5 秒の休止を入れて入力します。',
      expectedResult: '完了後に Ctrl+Z を 1 回押すと「次の文。」だけが消え、「最初の文。」が残る。',
      expectedAppendedText: '最初の文。次の文。',
      manualUndoCheck: '完了後に Ctrl+Z を 1 回押し、「次の文。」だけが消えるか確認してください。',
      plan: s5Plan,
    },
  ];
}

/**
 * Builds an independent single-gap trial plan for measuring Docs undo threshold T:
 * types `prefix` -> waits `gapMs` -> types `suffix`.
 * If 1 Undo removes only `suffix` (leaving `prefix`), then `gapMs >= T`.
 */
export function buildThresholdTrialPlan(gapMs: number, trialIndex: number): {
  plan: TypingPlan;
  prefix: string;
  suffix: string;
} {
  const prefix = `A${trialIndex}a`;
  const suffix = `B${trialIndex}b`;
  const units: PlanUnit[] = [
    { id: 0, surface: prefix, expected: prefix, reading: '', readingSource: 'none', needsReview: false, kind: 'direct' },
    { id: 1, surface: suffix, expected: suffix, reading: '', readingSource: 'none', needsReview: false, kind: 'direct' },
  ];
  // Type every character so multi-digit trial indexes (e.g. "A10a") are never truncated
  const rawEvents: Omit<PlanEvent, 't'>[] = [
    ...Array.from(prefix, (ch, idx): Omit<PlanEvent, 't'> =>
      idx === 0
        ? { dt: 0, unitId: 0, type: 'char', text: ch, pause: 'intra', resumable: true }
        : { dt: 80, unitId: 0, type: 'char', text: ch, pause: 'intra' },
    ),
    ...Array.from(suffix, (ch, idx): Omit<PlanEvent, 't'> =>
      idx === 0
        ? { dt: gapMs, unitId: 1, type: 'char', text: ch, pause: 'undoBoundary', resumable: true }
        : { dt: 80, unitId: 1, type: 'char', text: ch, pause: 'intra' },
    ),
  ];
  return {
    plan: makePlan(units, rawEvents),
    prefix,
    suffix,
  };
}
