import { resolve } from 'node:path';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadNodeTokenizer } from '../src/dict/loader.node';
import type { TokenizerAdapter } from '../src/dict/types';
import {
  DOCS_BG_COLOR_PRESETS,
  DOCS_HIGHLIGHT_COLOR_PRESETS,
  extractReferencedImageIds,
  extractTypedPlainText,
  FONT_SIZE_PRESETS,
  parseFormattedBlocks,
  parseInlineSpans,
} from '../src/planner/formatting';
import { detectManuscriptWarnings, normalizeLineEndings } from '../src/planner/normalize';
import {
  buildPlan,
  buildPlanFromUnits,
  reconstructTextFromEvents,
} from '../src/planner/planner';
import {
  DEFAULT_PLANNER_SETTINGS,
  parseAndNormalizePlan,
  type UndoUnit,
} from '../src/planner/schema';
import { getTimingBounds } from '../src/planner/timing';

let tokenizer: TokenizerAdapter;

beforeAll(async () => {
  const dictDir = resolve(import.meta.dirname, '..', 'public', 'dict');
  tokenizer = await loadNodeTokenizer(dictDir);
}, 30_000);

describe('Planner with real IPADIC dictionary', () => {
  it('uses kuromoji reading (not pronunciation) for 東京 and particles は/を', () => {
    const plan = buildPlan('私は東京で本を読む。', tokenizer, {
      maxBunsetsuPerUnit: 1,
      seed: 42,
    });

    const allReadings = plan.units.map((u) => u.reading).join('');
    expect(allReadings).toContain('わたしは');
    expect(allReadings).toContain('とうきょう');
    expect(allReadings).toContain('ほんを');
    expect(reconstructTextFromEvents(plan.events)).toBe('私は東京で本を読む。');
  });

  it('preserves exact normalized text across realistic multi-paragraph mixed manuscript', () => {
    const manuscript = [
      '私の名前は山田太郎です。Google Docs上で自然な日本語入力を再現します。',
      '2026年の目標は、コンピュータとUtsushiの検証を完了すること！',
      '　字下げされた段落や、改行・タブ\t・記号「括弧」・絵文字🎉も壊れません。',
    ].join('\r\n');

    const plan = buildPlan(manuscript, tokenizer, { seed: 99, undoUnit: 'sentence' });
    expect(reconstructTextFromEvents(plan.events)).toBe(normalizeLineEndings(manuscript));

    // Re-parse via Zod schema and verify timestamps are consistent
    const reparsed = parseAndNormalizePlan(JSON.parse(JSON.stringify(plan)));
    expect(reparsed.totalDurationMs).toBe(plan.totalDurationMs);
    expect(reparsed.events.length).toBe(plan.events.length);
  });

  it('enforces strict bidirectional clamping around thresholdMs for all undoUnit settings', () => {
    const sample = '今日は良い天気です、公園を歩きました。明日も晴れるでしょう。\n次の段落ではGoogleドキュメントを使います。';
    const undoUnits: UndoUnit[] = ['unit', 'comma', 'sentence'];

    for (const undoUnit of undoUnits) {
      const settings = {
        thresholdMs: 1200,
        intraMaxRatio: 0.7,
        boundaryMinRatio: 1.2,
        undoUnit,
        seed: 777,
      };
      const plan = buildPlan(sample, tokenizer, settings);
      const { intraMaxMs, undoMinMs } = getTimingBounds(plan.settings);

      let undoBoundaryCount = 0;
      for (let i = 1; i < plan.events.length; i++) {
        const ev = plan.events[i];
        if (ev.pause === 'undoBoundary') {
          undoBoundaryCount++;
          expect(ev.dt, `undoBoundary dt=${ev.dt} < ${undoMinMs} (${undoUnit})`).toBeGreaterThanOrEqual(
            undoMinMs,
          );
        } else {
          expect(ev.dt, `${ev.pause} dt=${ev.dt} > ${intraMaxMs} (${undoUnit})`).toBeLessThanOrEqual(
            intraMaxMs,
          );
        }
      }
      expect(undoBoundaryCount).toBeGreaterThan(0);
    }
  });

  it('keeps other units timings stable when one unit reading is edited', () => {
    const text = '今日は東京へ行きます。明日も晴れです。';
    const plan1 = buildPlan(text, tokenizer, { seed: 555, maxBunsetsuPerUnit: 1 });
    expect(plan1.units.length).toBeGreaterThanOrEqual(4);

    const editedUnits = plan1.units.map((u, idx) =>
      idx === 0 ? { ...u, reading: 'こんちは', readingSource: 'user' as const } : u,
    );
    const plan2 = buildPlanFromUnits(text, editedUnits, plan1.settings);

    const lastUnitId = plan1.units[plan1.units.length - 1].id;
    const dts1 = plan1.events.filter((e) => e.unitId === lastUnitId).map((e) => e.dt);
    const dts2 = plan2.events.filter((e) => e.unitId === lastUnitId).map((e) => e.dt);
    expect(dts2).toEqual(dts1);
  });

  it('satisfies lossless reconstruction invariant under property-based fuzzing', () => {
    const pieceArb = fc.constantFrom(
      '私', '東京', 'コンピュータ', 'テスト', 'です', '。', '、', '「', '」', 'ー',
      'Google', '2026', ' ', '\t', '\u3000', '\n', '🎉', '!', '?', 'ＡＢＣ',
    );
    const textArb = fc.array(pieceArb, { minLength: 1, maxLength: 16 }).map((parts) => parts.join(''));

    fc.assert(
      fc.property(textArb, fc.integer({ min: 1, max: 9999 }), (text, seed) => {
        const plan = buildPlan(text, tokenizer, { seed });
        expect(reconstructTextFromEvents(plan.events)).toBe(normalizeLineEndings(text));
      }),
      { numRuns: 40 },
    );
  });

  it('detects risky Docs auto-formatting patterns in manuscripts', () => {
    const warnings = detectManuscriptWarnings(
      '# 見出し\n1. リスト項目\nhttps://example.com -> テスト\n',
    );
    const codes = new Set(warnings.map((w) => w.code));
    expect(codes.has('markdown_heading')).toBe(true);
    expect(codes.has('auto_list')).toBe(true);
    expect(codes.has('url')).toBe(true);
    expect(codes.has('auto_replace')).toBe(true);
  });

  it('converts Japanese-IME symbols (θ, σ, ±, →, ※, ①) via hiragana while keeping keyboard symbols (＝, ：, －) direct', () => {
    const text = 'この課題ではθを使ったf(x)＝Lを考慮してください。標準偏差σ±1→※①：－';
    const plan = buildPlan(text, tokenizer, { seed: 42 });

    expect(reconstructTextFromEvents(plan.events)).toBe(text);

    const bySurface = new Map(plan.units.map((u) => [u.surface, u]));

    expect(bySurface.get('θ')).toMatchObject({ kind: 'ime', reading: 'しーた', needsReview: false });
    expect(bySurface.get('σ')).toMatchObject({ kind: 'ime', reading: 'しぐま', needsReview: false });
    expect(bySurface.get('±')).toMatchObject({ kind: 'ime', reading: 'ぷらすまいなす', needsReview: false });
    expect(bySurface.get('→')).toMatchObject({ kind: 'ime', reading: 'みぎ', needsReview: false });
    expect(bySurface.get('※')).toMatchObject({ kind: 'ime', reading: 'こめ', needsReview: false });
    expect(bySurface.get('①')).toMatchObject({ kind: 'ime', reading: 'まるいち', needsReview: false });

    // Fullwidth keyboard symbols stay direct fallback without needsReview warning
    expect(bySurface.get('＝')).toMatchObject({ kind: 'fallback', reading: '', needsReview: false });
    expect(bySurface.get('：')).toMatchObject({ kind: 'fallback', reading: '', needsReview: false });
    expect(bySurface.get('－')).toMatchObject({ kind: 'fallback', reading: '', needsReview: false });

    // Verify θ actually emits incremental composition snapshots ending in しーた -> θ -> commit θ
    const thetaUnit = bySurface.get('θ')!;
    const thetaEvents = plan.events.filter((e) => e.unitId === thetaUnit.id);
    const composeTexts = thetaEvents.filter((e) => e.type === 'compose').map((e) => e.text);
    expect(composeTexts).toContain('しーた');
    expect(composeTexts[composeTexts.length - 1]).toBe('θ');
    expect(thetaEvents[thetaEvents.length - 1]).toMatchObject({ type: 'commit', text: 'θ' });
  });

  it('splits consecutive IME symbols (αβ) into individual IME units and keeps blank-line double Enter snappy', () => {
    const text = '課題タイトル：例1\n\nαβを考慮する。';
    const plan = buildPlan(text, tokenizer, { seed: 77, undoUnit: 'sentence' });
    expect(reconstructTextFromEvents(plan.events)).toBe(text);

    const surfaces = plan.units.map((u) => u.surface);
    expect(surfaces).toContain('α');
    expect(surfaces).toContain('β');

    // Second newline right after first newline should NOT trigger a duplicate undoBoundary pause
    const newlineUnits = plan.units.filter((u) => u.kind === 'newline');
    expect(newlineUnits.length).toBe(2);
    const secondNewlineEvent = plan.events.find((e) => e.unitId === newlineUnits[1].id)!;
    expect(secondNewlineEvent.pause).toBe('boundary');
  });

  it('plans heading styles (#!, ##!, #..####) and per-style color overrides in natural order', () => {
    const manuscript = [
      '#! レポート題名',
      '## 課題内容',
      '### 詳細説明',
      '本文は{color:#cc0000}重要{/color}です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 123,
      enableFormatting: true,
      styleColors: {
        normal: null,
        title: null,
        subtitle: null,
        heading1: null,
        heading2: null,
        heading3: '#000000',
        heading4: null,
      },
    });

    expect(reconstructTextFromEvents(plan.events)).toBe(
      'レポート題名\n課題内容\n詳細説明\n本文は重要です。',
    );

    const formatActions = plan.events
      .filter((e) => e.type === 'format')
      .map((e) => e.action);

    expect(formatActions).toEqual([
      { kind: 'paragraphStyle', style: 'title' },
      { kind: 'paragraphStyle', style: 'heading2' },
      { kind: 'paragraphStyle', style: 'heading3' },
      { kind: 'textColor', color: '#000000', scope: 'backwardChars', charCount: 4 },
      { kind: 'textColor', color: '#cc0000', scope: 'backwardChars', charCount: 2 },
      { kind: 'textColor', color: '#000000', scope: 'cursor' },
    ]);

    // Verify natural flow for Heading 2: text commit happens BEFORE heading2 style, which happens BEFORE Enter
    const h2TextIdx = plan.events.findIndex((e) => e.type === 'commit' && e.text?.includes('課題'));
    const h2StyleIdx = plan.events.findIndex(
      (e) => e.type === 'format' && e.action?.kind === 'paragraphStyle' && e.action.style === 'heading2',
    );
    const h2EnterIdx = plan.events.findIndex(
      (e, idx) => idx > h2StyleIdx && e.type === 'key' && e.key === 'Enter',
    );
    expect(h2TextIdx).toBeGreaterThan(-1);
    expect(h2StyleIdx).toBeGreaterThan(h2TextIdx);
    expect(h2EnterIdx).toBeGreaterThan(h2StyleIdx);
  });

  it('keeps markup literal when enableFormatting is false', () => {
    const manuscript = '## 見出しテスト\n{color:red}赤{/color}';
    const plan = buildPlan(manuscript, tokenizer, {
      seed: 12,
      enableFormatting: false,
    });
    expect(reconstructTextFromEvents(plan.events)).toBe(manuscript);
    expect(plan.events.some((e) => e.type === 'format')).toBe(false);
  });

  it('defaults subtitle, heading3, and heading4 to black (#000000) and enables tableHeaderBold', () => {
    expect(DEFAULT_PLANNER_SETTINGS.styleColors).toEqual({
      normal: null,
      title: null,
      subtitle: '#000000',
      heading1: null,
      heading2: null,
      heading3: '#000000',
      heading4: '#000000',
    });
    expect(DEFAULT_PLANNER_SETTINGS.tableHeaderBold).toBe(true);
    expect(DEFAULT_PLANNER_SETTINGS.tableHeaderAlign).toBeNull();
    expect(DEFAULT_PLANNER_SETTINGS.tableHeaderBgColor).toBeNull();
  });

  it('parses and plans a 2x3 Markdown table with header bold ON/OFF and bidirectional timing bounds', () => {
    const table = [
      '| 項目 | 数値 | 備考 |',
      '| :--- | :---: | ---: |',
      '| 平均 | 10 | OK |',
    ].join('\n');

    const planBoldOn = buildPlan(table, tokenizer, {
      seed: 31,
      enableFormatting: true,
      tableHeaderBold: true,
    });

    expect(reconstructTextFromEvents(planBoldOn.events)).toBe(
      // Docs keeps the (empty) host paragraph above a table, hence the leading newline
      `\n${extractTypedPlainText(table, true)}`,
    );
    expect(reconstructTextFromEvents(planBoldOn.events)).toBe('\n項目\t数値\t備考\n平均\t10\tOK');

    const actionsOn = planBoldOn.events
      .filter((e) => e.type === 'format')
      .map((e) => e.action);
    expect(actionsOn).toEqual([
      { kind: 'insertTable', rows: 2, cols: 3 },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'textAlign', align: 'center' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'textAlign', align: 'right' },
      { kind: 'tableNextCell', isRowBreak: true },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'center' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'right' },
      { kind: 'exitTable' },
    ]);

    // Verify bidirectional clamping around thresholdMs
    const { intraMaxMs, undoMinMs } = getTimingBounds(planBoldOn.settings);
    for (let i = 1; i < planBoldOn.events.length; i++) {
      const ev = planBoldOn.events[i];
      if (ev.pause === 'undoBoundary') {
        expect(ev.dt).toBeGreaterThanOrEqual(undoMinMs);
      } else {
        expect(ev.dt).toBeLessThanOrEqual(intraMaxMs);
      }
    }

    const planBoldOff = buildPlan(table, tokenizer, {
      seed: 31,
      enableFormatting: true,
      tableHeaderBold: false,
    });
    expect(
      planBoldOff.events.some((e) => e.type === 'format' && e.action?.kind === 'bold'),
    ).toBe(false);
  });

  it('supports inline colors, escaped pipes, and optional outer pipes inside Markdown tables', () => {
    const table = [
      '項目 | 状態',
      '--- | ---',
      '値A \\| B | {color:#cc0000}警告{/color}あり',
    ].join('\n');

    const blocks = parseFormattedBlocks(table, true);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe('table');
    if (blocks[0].type === 'table') {
      expect(blocks[0].colCount).toBe(2);
      expect(blocks[0].rows[1][0].plainText).toBe('値A | B');
      expect(blocks[0].rows[1][1].plainText).toBe('警告あり');
      expect(blocks[0].rows[1][1].hasInlineStyles).toBe(true);
    }

    const plan = buildPlan(table, tokenizer, { seed: 44, enableFormatting: true });
    expect(reconstructTextFromEvents(plan.events)).toBe('\n項目\t状態\n値A | B\t警告あり');
    const colorActions = plan.events
      .filter((e) => e.type === 'format' && e.action?.kind === 'textColor')
      .map((e) => e.action);
    expect(colorActions).toEqual([
      { kind: 'textColor', color: '#cc0000', scope: 'backwardChars', charCount: 2 },
      { kind: 'textColor', color: '#000000', scope: 'cursor' },
    ]);
  });

  it('caps insertTable rows at 20 while still typing all 22 rows via Tab', () => {
    const lines = ['| A | B |', '| --- | --- |'];
    for (let i = 1; i <= 21; i++) {
      lines.push(`| r${i} | v${i} |`);
    }
    const manuscript = lines.join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 55,
      enableFormatting: true,
      tableHeaderBold: false,
    });
    const insertAction = plan.events.find(
      (e) => e.type === 'format' && e.action?.kind === 'insertTable',
    )?.action;
    expect(insertAction).toEqual({ kind: 'insertTable', rows: 20, cols: 2 });

    const reconstructed = reconstructTextFromEvents(plan.events);
    expect(reconstructed.split('\n')).toHaveLength(23); // leading empty paragraph kept above the table by Docs
    expect(reconstructed).toContain('r21\tv21');
  });

  it('transitions cleanly from table exitTable to following body text without duplicate newline and enforces paragraph pause', () => {
    const manuscript = [
      '## 表の前',
      '| 列1 | 列2 |',
      '| --- | --- |',
      '| 1 | 2 |',
      '次の段落です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, { seed: 88, enableFormatting: true });
    expect(reconstructTextFromEvents(plan.events)).toBe('表の前\n列1\t列2\n1\t2\n次の段落です。');
    expect(extractTypedPlainText(manuscript, true)).toBe('表の前\n列1\t列2\n1\t2\n次の段落です。');

    const exitIdx = plan.events.findIndex(
      (e) => e.type === 'format' && e.action?.kind === 'exitTable',
    );
    expect(exitIdx).toBeGreaterThan(-1);
    expect(plan.events[exitIdx].action).toEqual({ kind: 'exitTable', followedByBlock: true });
    // Next event after exitTable should NOT be Enter, and should carry an undoBoundary pause
    const afterExitEv = plan.events[exitIdx + 1];
    expect(afterExitEv.key).not.toBe('Enter');
    expect(afterExitEv.pause).toBe('undoBoundary');

    // insertTable itself should also start with an undoBoundary pause when preceded by another unit
    const insertEv = plan.events.find(
      (e) => e.type === 'format' && e.action?.kind === 'insertTable',
    )!;
    expect(insertEv.pause).toBe('undoBoundary');

    // When enableFormatting is false, table markdown stays literal
    const plainPlan = buildPlan(manuscript, tokenizer, { seed: 88, enableFormatting: false });
    expect(reconstructTextFromEvents(plainPlan.events)).toBe(manuscript);
    expect(plainPlan.events.some((e) => e.type === 'format')).toBe(false);
  });

  it('supports {align:...} on headings and normal paragraphs with auto-reset to left', () => {
    const manuscript = [
      '#! {align:center}実験レポート',
      '通常段落1',
      '{align:right}2026年12月18日',
      '',
      '通常段落2',
      '{ALIGN:両端}均等割り付け段落',
      '## {align:中央}見出し2',
      '通常段落3',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 101,
      enableFormatting: true,
      styleColors: {
        normal: null,
        title: null,
        subtitle: null,
        heading1: null,
        heading2: null,
        heading3: null,
        heading4: null,
      },
    });

    expect(reconstructTextFromEvents(plan.events)).toBe(
      [
        '実験レポート',
        '通常段落1',
        '2026年12月18日',
        '',
        '通常段落2',
        '均等割り付け段落',
        '見出し2',
        '通常段落3',
      ].join('\n'),
    );

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'paragraphStyle', style: 'title' },
      { kind: 'textAlign', align: 'center' },
      // Reset to left after centered title so Google Docs alignment inheritance cannot leak
      { kind: 'textAlign', align: 'left' },
      { kind: 'textAlign', align: 'right' },
      // Empty line skipped; next non-empty normal paragraph resets alignment to left
      { kind: 'textAlign', align: 'left' },
      { kind: 'textAlign', align: 'justify' },
      { kind: 'paragraphStyle', style: 'heading2' },
      { kind: 'textAlign', align: 'center' },
      // Reset to left after centered heading2
      { kind: 'textAlign', align: 'left' },
    ]);

    // Ensure textAlign never breaks undo mid-heading or mid-paragraph
    const { intraMaxMs } = getTimingBounds(plan.settings);
    const titleAlignEv = plan.events.find(
      (e) => e.type === 'format' && e.action?.kind === 'textAlign' && e.action.align === 'center',
    )!;
    expect(titleAlignEv.pause).not.toBe('undoBoundary');
    expect(titleAlignEv.dt).toBeLessThanOrEqual(intraMaxMs);
  });

  it('resolves table cell alignment priority (cell > tableHeaderAlign > colAligns) and overrides', () => {
    const table = [
      '| {align:right}項目 | 数値 | 備考 |',
      '| :--- | :---: | ---: |',
      '| {align:center}平均 | {align:left}10 | OK |',
    ].join('\n');

    const blocks = parseFormattedBlocks(table, true);
    expect(blocks[0].type).toBe('table');
    if (blocks[0].type === 'table') {
      expect(blocks[0].colAligns).toEqual(['left', 'center', 'right']);
    }

    const plan = buildPlan(table, tokenizer, {
      seed: 202,
      enableFormatting: true,
      tableHeaderBold: false,
      tableHeaderAlign: 'center',
    });

    expect(reconstructTextFromEvents(plan.events)).toBe('\n項目\t数値\t備考\n平均\t10\tOK');
    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'insertTable', rows: 2, cols: 3 },
      // Row 0: cell(0,0) overrides headerAlign with right; (0,1) & (0,2) use tableHeaderAlign=center
      { kind: 'textAlign', align: 'right' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'center' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'center' },
      { kind: 'tableNextCell', isRowBreak: true },
      // Row 1: (1,0) cell override center; (1,1) cell override left over colAlign=center; (1,2) colAlign=right
      { kind: 'textAlign', align: 'center' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'left' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'right' },
      { kind: 'exitTable' },
    ]);
  });

  it('resolves table cell/row/col/header background color priority and preserves plain text', () => {
    expect(DOCS_BG_COLOR_PRESETS.length).toBe(9);
    const table = [
      '| {colbg:lightblue}項目 | 値 | {bg:white}備考 |',
      '| --- | --- | --- |',
      '| {rowbg:lightgray}A | 10 | {bg:lightred}NG |',
      '| B | 20 | OK |',
    ].join('\n');

    const plan = buildPlan(table, tokenizer, {
      seed: 303,
      enableFormatting: true,
      tableHeaderBold: false,
      tableHeaderBgColor: '#cfe2f3',
    });

    expect(extractTypedPlainText(table, true)).toBe('項目\t値\t備考\nA\t10\tNG\nB\t20\tOK');
    expect(reconstructTextFromEvents(plan.events)).toBe('\n項目\t値\t備考\nA\t10\tNG\nB\t20\tOK');

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'insertTable', rows: 3, cols: 3 },
      // Row 0: (0,0) colbg=lightblue, (0,1) tableHeaderBgColor=#cfe2f3, (0,2) cell bg=white overrides headerBgColor
      { kind: 'cellBgColor', color: '#cfe2f3' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'cellBgColor', color: '#cfe2f3' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'cellBgColor', color: '#ffffff' },
      { kind: 'tableNextCell', isRowBreak: true },
      // Row 1: rowbg=lightgray beats colbg=lightblue; cell bg=lightred beats rowbg=lightgray
      { kind: 'cellBgColor', color: '#efefef' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'cellBgColor', color: '#efefef' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'cellBgColor', color: '#f4cccc' },
      { kind: 'tableNextCell', isRowBreak: true },
      // Row 2: (2,0) inherits colbg=lightblue; (2,1) and (2,2) have no bg
      { kind: 'cellBgColor', color: '#cfe2f3' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'exitTable' },
    ]);
  });

  it('uses natural counter readings after ASCII numbers (2026年12月18日, 5人, 3時10分)', () => {
    const text = '2026年12月18日に5人で3時10分から2回実験しました。';
    const plan = buildPlan(text, tokenizer, { seed: 404, maxBunsetsuPerUnit: 1 });
    expect(reconstructTextFromEvents(plan.events)).toBe(text);

    const readingBySurface = new Map(plan.units.map((u) => [u.surface, u.reading]));
    expect(readingBySurface.get('年')).toBe('ねん');
    expect(readingBySurface.get('月')).toBe('がつ');
    expect(readingBySurface.get('日に')).toBe('にちに');
    expect(readingBySurface.get('人で')).toBe('にんで');
    expect(readingBySurface.get('時')).toBe('じ');
    expect(readingBySurface.get('分から')).toBe('ふんから');
    expect(readingBySurface.get('回実験')).toBe('かいじっけん');
  });

  it('parses standalone ![alt](img:id) lines, extracts referenced IDs, and plans insertImage with alignment & undoBoundary', () => {
    const manuscript = [
      '本文1です。',
      '![図1](img:1)',
      '{align:center}![構成図](img:fig_2)',
      '本文2です。',
      '![再掲](img:1){align:右}',
    ].join('\n');

    expect(extractReferencedImageIds(manuscript, true)).toEqual(['img:1', 'img:fig_2']);
    expect(extractReferencedImageIds(manuscript, false)).toEqual([]);

    const blocks = parseFormattedBlocks(manuscript, true);
    expect(blocks.map((b) => b.type)).toEqual(['line', 'image', 'image', 'line', 'image']);
    if (blocks[1].type === 'image' && blocks[2].type === 'image' && blocks[4].type === 'image') {
      expect(blocks[1]).toEqual({ type: 'image', imageId: 'img:1', alt: '図1', align: null });
      expect(blocks[2]).toEqual({
        type: 'image',
        imageId: 'img:fig_2',
        alt: '構成図',
        align: 'center',
      });
      expect(blocks[4]).toEqual({ type: 'image', imageId: 'img:1', alt: '再掲', align: 'right' });
    }

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 505,
      enableFormatting: true,
      imageDefaultAlign: null,
    });

    const expectedPlain = ['本文1です。', '', '', '本文2です。', ''].join('\n');
    expect(extractTypedPlainText(manuscript, true)).toBe(expectedPlain);
    expect(reconstructTextFromEvents(plan.events)).toBe(expectedPlain);

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'insertImage', imageId: 'img:1', alt: '図1' },
      { kind: 'textAlign', align: 'center' },
      { kind: 'insertImage', imageId: 'img:fig_2', alt: '構成図' },
      { kind: 'textAlign', align: 'left' },
      { kind: 'textAlign', align: 'right' },
      { kind: 'insertImage', imageId: 'img:1', alt: '再掲' },
    ]);

    // First insertImage (preceded by newline) has undoBoundary pause
    const img1Ev = plan.events.find(
      (e) => e.type === 'format' && e.action?.kind === 'insertImage' && e.action.imageId === 'img:1',
    )!;
    expect(img1Ev.pause).toBe('undoBoundary');

    // Second insertImage (immediately preceded by textAlign for the same image) has boundary (unit) pause,
    // while the preceding textAlign after newline has undoBoundary
    const centerAlignIdx = plan.events.findIndex(
      (e) => e.type === 'format' && e.action?.kind === 'textAlign' && e.action.align === 'center',
    );
    expect(plan.events[centerAlignIdx].pause).toBe('undoBoundary');
    expect(plan.events[centerAlignIdx + 1].action).toEqual({
      kind: 'insertImage',
      imageId: 'img:fig_2',
      alt: '構成図',
    });
    expect(plan.events[centerAlignIdx + 1].pause).toBe('boundary');

    // Following block after newline following insertImage has undoBoundary
    const afterImg2NewlineIdx = centerAlignIdx + 2;
    expect(plan.events[afterImg2NewlineIdx].key).toBe('Enter');
    expect(plan.events[afterImg2NewlineIdx + 1].pause).toBe('undoBoundary');
  });

  it('applies imageDefaultAlign when image has no explicit {align:...} and keeps ![alt](img:N) literal when formatting is off', () => {
    const manuscript = '![図1](img:1)\n後続の本文です。';
    const plan = buildPlan(manuscript, tokenizer, {
      seed: 606,
      enableFormatting: true,
      imageDefaultAlign: 'center',
    });

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'textAlign', align: 'center' },
      { kind: 'insertImage', imageId: 'img:1', alt: '図1' },
      { kind: 'textAlign', align: 'left' },
    ]);

    const plainPlan = buildPlan(manuscript, tokenizer, {
      seed: 606,
      enableFormatting: false,
      imageDefaultAlign: 'center',
    });
    expect(reconstructTextFromEvents(plainPlan.events)).toBe(manuscript);
    expect(plainPlan.events.some((e) => e.type === 'format')).toBe(false);
  });

  it('parses and plans Phase D inline styles (bold, italic, underline, strike, highlight, fontSize) and nested combinations without breaking math', () => {
    expect(DOCS_HIGHLIGHT_COLOR_PRESETS.length).toBe(8);
    expect(FONT_SIZE_PRESETS).toEqual([9, 10, 11, 12, 14, 16, 18, 20, 24]);

    const spans = parseInlineSpans(
      '3 * 4 と **太字** *italic* ++下線++ ~~取消~~ {size:16}大{/size} {hl:#fff2cc}蛍光{/hl} **{color:red}重要{/color}**',
    );
    expect(spans).toEqual([
      { text: '3 * 4 と ', color: null },
      { text: '太字', color: null, bold: true },
      { text: ' ', color: null },
      { text: 'italic', color: null, italic: true },
      { text: ' ', color: null },
      { text: '下線', color: null, underline: true },
      { text: ' ', color: null },
      { text: '取消', color: null, strike: true },
      { text: ' ', color: null },
      { text: '大', color: null, fontSize: 16 },
      { text: ' ', color: null },
      { text: '蛍光', color: null, highlight: '#fff2cc' },
      { text: ' ', color: null },
      { text: '重要', color: '#cc0000', bold: true },
    ]);

    const manuscript = [
      '## 見出し **強調**',
      '3 * 4 は **12**、{highlight:yellow}~~古い~~ 新しい{/highlight}、{size:16}大きい{/size}、++下線++、*斜体*です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 707,
      enableFormatting: true,
      defaultFontSize: 11,
      styleColors: {
        normal: null,
        title: null,
        subtitle: null,
        heading1: null,
        heading2: null,
        heading3: null,
        heading4: null,
      },
    });

    const expectedPlain = '見出し 強調\n3 * 4 は 12、古い 新しい、大きい、下線、斜体です。';
    expect(extractTypedPlainText(manuscript, true)).toBe(expectedPlain);
    expect(reconstructTextFromEvents(plan.events)).toBe(expectedPlain);

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      // Heading with inline bold applies paragraphStyle first, then bold + cursor reset to prevent leaking past Enter
      { kind: 'paragraphStyle', style: 'heading2' },
      { kind: 'inlineFormat', style: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'bold', scope: 'cursor' },
      // Normal line inline formats + resets
      { kind: 'inlineFormat', style: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'bold', scope: 'cursor' },
      { kind: 'inlineFormat', style: 'strike', scope: 'backwardChars', charCount: 2 },
      { kind: 'highlightColor', color: '#ffff00', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'strike', scope: 'cursor' },
      { kind: 'highlightColor', color: null, scope: 'cursor' },
      { kind: 'highlightColor', color: '#ffff00', scope: 'backwardChars', charCount: 4 },
      { kind: 'highlightColor', color: null, scope: 'cursor' },
      { kind: 'fontSize', size: 16, scope: 'backwardChars', charCount: 3 },
      { kind: 'fontSize', size: 11, scope: 'cursor' },
      { kind: 'inlineFormat', style: 'underline', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'underline', scope: 'cursor' },
      { kind: 'inlineFormat', style: 'italic', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'italic', scope: 'cursor' },
    ]);

    const { intraMaxMs } = getTimingBounds(plan.settings);
    for (const ev of plan.events) {
      if (
        ev.type === 'format' &&
        (ev.action?.kind === 'inlineFormat' ||
          ev.action?.kind === 'highlightColor' ||
          ev.action?.kind === 'fontSize')
      ) {
        expect(ev.pause).not.toBe('undoBoundary');
        expect(ev.dt).toBeLessThanOrEqual(intraMaxMs);
      }
    }
  });

  it('parses and plans bulleted & numbered lists with nesting, type switching, and listExit to body text', () => {
    const manuscript = [
      '前置きです。',
      '- 親項目A',
      '  - 子項目1',
      '    * 孫項目1',
      '- 親項目B',
      '1. 番号1',
      '  2. ネスト番号',
      '後続の本文です。',
    ].join('\n');

    const blocks = parseFormattedBlocks(manuscript, true);
    expect(blocks.map((b) => b.type)).toEqual(['line', 'list', 'list', 'line']);
    if (blocks[1].type === 'list') {
      expect(blocks[1].items.map((it) => ({ type: it.listType, indent: it.indent }))).toEqual([
        { type: 'bullet', indent: 0 },
        { type: 'bullet', indent: 1 },
        { type: 'bullet', indent: 2 },
        { type: 'bullet', indent: 0 },
      ]);
    }
    if (blocks[2].type === 'list') {
      expect(blocks[2].items.map((it) => ({ type: it.listType, indent: it.indent }))).toEqual([
        { type: 'ordered', indent: 0 },
        { type: 'ordered', indent: 1 },
      ]);
    }

    const plan = buildPlan(manuscript, tokenizer, { seed: 808, enableFormatting: true });
    const expectedPlain = [
      '前置きです。',
      '親項目A',
      '子項目1',
      '孫項目1',
      '親項目B',
      '番号1',
      'ネスト番号',
      '後続の本文です。',
    ].join('\n');
    expect(extractTypedPlainText(manuscript, true)).toBe(expectedPlain);
    expect(reconstructTextFromEvents(plan.events)).toBe(expectedPlain);

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'listStart', listType: 'bullet' },
      { kind: 'listIndent', delta: 1 },
      { kind: 'listIndent', delta: 1 },
      { kind: 'listIndent', delta: -2 },
      { kind: 'listExit', lastIndent: 0, followedByBlock: true },
      { kind: 'listStart', listType: 'ordered' },
      { kind: 'listIndent', delta: 1 },
      { kind: 'listExit', lastIndent: 1, followedByBlock: true },
    ]);

    // Last listExit should NOT be followed by Enter, and the next event should carry undoBoundary
    const exitEvents = plan.events
      .map((e, idx) => ({ e, idx }))
      .filter(({ e }) => e.type === 'format' && e.action?.kind === 'listExit');
    expect(exitEvents).toHaveLength(2);
    for (const { idx } of exitEvents) {
      expect(plan.events[idx].pause).not.toBe('undoBoundary');
      expect(plan.events[idx + 1].key).not.toBe('Enter');
      expect(plan.events[idx + 1].pause).toBe('undoBoundary');
    }

    // Bidirectional clamping invariant across the entire list + body plan
    const { intraMaxMs, undoMinMs } = getTimingBounds(plan.settings);
    for (let i = 1; i < plan.events.length; i++) {
      const ev = plan.events[i];
      if (ev.pause === 'undoBoundary') {
        expect(ev.dt).toBeGreaterThanOrEqual(undoMinMs);
      } else {
        expect(ev.dt).toBeLessThanOrEqual(intraMaxMs);
      }
    }

    // Trailing list at end of manuscript does not emit listExit
    const trailingListPlan = buildPlan('- 最後1\n- 最後2', tokenizer, {
      seed: 809,
      enableFormatting: true,
    });
    expect(
      trailingListPlan.events.some((e) => e.type === 'format' && e.action?.kind === 'listExit'),
    ).toBe(false);
    expect(reconstructTextFromEvents(trailingListPlan.events)).toBe('最後1\n最後2');
  });

  it('suppresses auto_list and bold warnings when enableFormatting is true while keeping literal behavior when false', () => {
    const sample = '- 箇条書き\n* アスタリスク\n1. 番号\n**太字**\n• 中黒リスト\n1) 丸括弧番号\n';
    const warningsOn = detectManuscriptWarnings(sample, { enableFormatting: true });
    expect(warningsOn.filter((w) => w.code === 'markdown_heading')).toHaveLength(0);
    expect(warningsOn.filter((w) => w.code === 'auto_list').map((w) => w.line)).toEqual([5, 6]);

    const warningsOff = detectManuscriptWarnings(sample, { enableFormatting: false });
    expect(warningsOff.filter((w) => w.code === 'markdown_heading')).toHaveLength(1);
    expect(warningsOff.filter((w) => w.code === 'auto_list')).toHaveLength(5);

    const plainPlan = buildPlan('- 項目\n**太字**', tokenizer, {
      seed: 909,
      enableFormatting: false,
    });
    expect(reconstructTextFromEvents(plainPlan.events)).toBe('- 項目\n**太字**');
    expect(plainPlan.events.some((e) => e.type === 'format')).toBe(false);
  });

  it('parses and plans Phase E links ([label](url)) and comments ({comment:memo}target{/comment}) including nested spans', () => {
    const spans = parseInlineSpans(
      '[公式サイト](https://example.com)と[**公式**サイト](https://example.com)と[連絡](mailto:info@example.com)と{comment:理由}{hl:#fff2cc}重要{/hl}{/comment}',
    );
    expect(spans).toEqual([
      { text: '公式サイト', color: null, linkUrl: 'https://example.com' },
      { text: 'と', color: null },
      { text: '公式', color: null, bold: true, linkUrl: 'https://example.com' },
      { text: 'サイト', color: null, linkUrl: 'https://example.com' },
      { text: 'と', color: null },
      { text: '連絡', color: null, linkUrl: 'mailto:info@example.com' },
      { text: 'と', color: null },
      { text: '重要', color: null, highlight: '#fff2cc', comment: '理由' },
    ]);

    // Image syntax ![alt](img:1) must not be treated as a Markdown link
    const imageLikeSpans = parseInlineSpans('![図1](img:1)と![写真](https://example.com/a.png)');
    expect(imageLikeSpans.every((s) => s.linkUrl === undefined)).toBe(true);

    const longMemo = 'これは18文字を超える長いコメントメモです';
    const manuscript = [
      '詳細は[公式サイト](https://example.com)と[**公式**サイト](https://example.com)を確認。',
      `{comment:要確認}対象テキスト{/comment}と{comment:理由}{hl:#fff2cc}重要{/hl}{/comment}と{comment:${longMemo}}末尾{/comment}です。`,
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 1010,
      enableFormatting: true,
    });

    const expectedPlain = [
      '詳細は公式サイトと公式サイトを確認。',
      '対象テキストと重要と末尾です。',
    ].join('\n');
    expect(extractTypedPlainText(manuscript, true)).toBe(expectedPlain);
    expect(reconstructTextFromEvents(plan.events)).toBe(expectedPlain);

    const actions = plan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(actions).toEqual([
      { kind: 'insertLink', url: 'https://example.com', charCount: 5 },
      { kind: 'inlineFormat', style: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'bold', scope: 'cursor' },
      // Contiguous spans inside [**公式**サイト](https://example.com) merge into a single 5-char link
      { kind: 'insertLink', url: 'https://example.com', charCount: 5 },
      { kind: 'addComment', comment: '要確認', charCount: 6 },
      { kind: 'highlightColor', color: '#fff2cc', scope: 'backwardChars', charCount: 2 },
      { kind: 'addComment', comment: '理由', charCount: 2 },
      { kind: 'highlightColor', color: null, scope: 'cursor' },
      { kind: 'addComment', comment: longMemo, charCount: 2 },
    ]);

    const formatSurfaces = plan.units.filter((u) => u.kind === 'format').map((u) => u.surface);
    expect(formatSurfaces).toContain('リンク → https://example.com（5文字）');
    expect(formatSurfaces).toContain('コメント → 「要確認」');
    expect(formatSurfaces).toContain(`コメント → 「${longMemo.slice(0, 18)}…」`);

    const { intraMaxMs } = getTimingBounds(plan.settings);
    for (const ev of plan.events) {
      if (
        ev.type === 'format' &&
        (ev.action?.kind === 'insertLink' || ev.action?.kind === 'addComment')
      ) {
        expect(ev.pause).not.toBe('undoBoundary');
        expect(ev.dt).toBeLessThanOrEqual(intraMaxMs);
      }
    }
  });

  it('suppresses url warnings inside Markdown links when enableFormatting is true while keeping bare URL warnings and literal fallback when false', () => {
    const sample = [
      '[公式サイト](https://example.com)を参照してください。',
      '[**公式**サイト](https://sub.example.com/path)と https://bare.example.com です。',
      '{comment:要確認}対象テキスト{/comment}',
    ].join('\n');

    const warningsOn = detectManuscriptWarnings(sample, { enableFormatting: true });
    const urlWarningsOn = warningsOn.filter((w) => w.code === 'url');
    expect(urlWarningsOn).toHaveLength(1);
    expect(urlWarningsOn[0].line).toBe(2);
    expect(urlWarningsOn[0].sample).toContain('https://bare.example.com');

    const warningsOff = detectManuscriptWarnings(sample, { enableFormatting: false });
    expect(warningsOff.filter((w) => w.code === 'url').map((w) => w.line)).toEqual([1, 2]);

    const plainPlan = buildPlan(sample, tokenizer, {
      seed: 1111,
      enableFormatting: false,
    });
    expect(reconstructTextFromEvents(plainPlan.events)).toBe(sample);
    expect(plainPlan.events.some((e) => e.type === 'format')).toBe(false);
  });

  it('prevents P0-1 double bold toggle on **header** cells, P0-2 heading fontSize reset, P0-3 list/table alignment leak, and P1-9 false positives', () => {
    // P1-9: false positives & ***bold+italic***
    const fpSpans = parseInlineSpans('C++ と C++ の 2*3*4 と a ~~ b ~~ c と ***強調***');
    expect(fpSpans).toEqual([
      { text: 'C++ と C++ の 2*3*4 と a ~~ b ~~ c と ', color: null },
      { text: '強調', color: null, bold: true, italic: true },
    ]);

    // P0-1: | **項目** | with tableHeaderBold: true must NOT double-toggle bold
    const tablePlan = buildPlan('| **項目** | 値 |\n| --- | --- |\n| A | 1 |', tokenizer, {
      seed: 1201,
      enableFormatting: true,
      tableHeaderBold: true,
    });
    const tableActions = tablePlan.events.filter((e) => e.type === 'format').map((e) => e.action);
    expect(tableActions).toEqual([
      { kind: 'insertTable', rows: 2, cols: 2 },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 1 },
      { kind: 'tableNextCell', isRowBreak: true },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'exitTable' },
    ]);

    // P0-2: {size:28} inside heading1 resets to 20pt (heading1 default), not 11pt
    const headingSizePlan = buildPlan('# 見出し{size:28}特大{/size}の続き', tokenizer, {
      seed: 1202,
      enableFormatting: true,
      defaultFontSize: 11,
      styleColors: {
        normal: null,
        title: null,
        subtitle: null,
        heading1: null,
        heading2: null,
        heading3: null,
        heading4: null,
      },
    });
    const headingSizeActions = headingSizePlan.events
      .filter((e) => e.type === 'format')
      .map((e) => e.action);
    expect(headingSizeActions).toEqual([
      { kind: 'paragraphStyle', style: 'heading1' },
      { kind: 'fontSize', size: 28, scope: 'backwardChars', charCount: 2 },
      { kind: 'fontSize', size: 20, scope: 'cursor' },
    ]);

    // P0-3: aligned last list item resets alignment to left on following body paragraph
    const listAlignPlan = buildPlan('- {align:right}右寄せ項目\n次の本文です。', tokenizer, {
      seed: 1203,
      enableFormatting: true,
    });
    const listAlignActions = listAlignPlan.events
      .filter((e) => e.type === 'format')
      .map((e) => e.action);
    expect(listAlignActions).toEqual([
      { kind: 'listStart', listType: 'bullet' },
      { kind: 'textAlign', align: 'right' },
      { kind: 'listExit', lastIndent: 0, followedByBlock: true },
      { kind: 'textAlign', align: 'left' },
    ]);
  });

  it('fixes IPADIC compound misreadings (誤検出, リスト直後, 親項目/親ノード) and warns on numbered heading prefix (# 1. ...)', () => {
    const plan = buildPlan('誤検出防止と誤検出チェック、リスト直後の親項目と親ノード、親友。', tokenizer, {
      seed: 1301,
      enableFormatting: true,
      maxBunsetsuPerUnit: 1,
    });
    const readings = plan.units
      .filter((u) => u.kind === 'ime')
      .map((u) => `${u.surface}:${u.reading}`);
    expect(readings).toEqual([
      '誤検出防止と:ごけんしゅつぼうしと',
      '誤検出チェック:ごけんしゅつちぇっく',
      'リスト直後の:りすとちょくごの',
      '親項目と:おやこうもくと',
      '親ノード:おやのーど',
      '親友:しんゆう',
    ]);

    const headingWarnings = detectManuscriptWarnings('# 1. 見出しの検証\n## 1.1 サブ見出し', {
      enableFormatting: true,
    });
    expect(headingWarnings.filter((w) => w.code === 'auto_list').map((w) => w.line)).toEqual([1]);
  });

  it('supports turbo speed preset (~35ms) faster than fast while preserving lossless text and Undo boundaries', () => {
    const sample =
      '本日は晴天なり。Googleドキュメント上で自然な日本語入力を超速で再現できることを確認します。\n次の段落では表や箇条書きも問題なく入力できます。';

    const slowPlan = buildPlan(sample, tokenizer, { seed: 2026, preset: 'slow' });
    const normalPlan = buildPlan(sample, tokenizer, { seed: 2026, preset: 'normal' });
    const fastPlan = buildPlan(sample, tokenizer, { seed: 2026, preset: 'fast' });
    const turboPlan = buildPlan(sample, tokenizer, { seed: 2026, preset: 'turbo' });

    expect(reconstructTextFromEvents(turboPlan.events)).toBe(sample);
    expect(turboPlan.totalDurationMs).toBeLessThan(fastPlan.totalDurationMs);
    expect(fastPlan.totalDurationMs).toBeLessThan(normalPlan.totalDurationMs);
    expect(normalPlan.totalDurationMs).toBeLessThan(slowPlan.totalDurationMs);

    const turboIntraDts = turboPlan.events
      .slice(1)
      .filter((ev) => ev.pause === 'intra')
      .map((ev) => ev.dt);
    const fastIntraDts = fastPlan.events
      .slice(1)
      .filter((ev) => ev.pause === 'intra')
      .map((ev) => ev.dt);
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    expect(avg(turboIntraDts)).toBeLessThan(avg(fastIntraDts) * 0.55);

    const { intraMaxMs, undoMinMs, baseMedianMs } = getTimingBounds(turboPlan.settings);
    expect(baseMedianMs).toBe(35);
    let undoBoundaryCount = 0;
    for (let i = 1; i < turboPlan.events.length; i++) {
      const ev = turboPlan.events[i];
      if (ev.pause === 'undoBoundary') {
        undoBoundaryCount++;
        expect(ev.dt).toBeGreaterThanOrEqual(undoMinMs);
      } else {
        expect(ev.dt).toBeLessThanOrEqual(intraMaxMs);
      }
    }
    expect(undoBoundaryCount).toBeGreaterThan(0);
  });
});

describe('Paragraph spacing around tables', () => {
  const tableText = '| 項目 | 状態 |\n| --- | --- |\n| A | 完了 |';
  const typed = (manuscript: string) =>
    reconstructTextFromEvents(
      buildPlan(manuscript, tokenizer, { seed: 7, enableFormatting: true, tableHeaderBold: false })
        .events,
    );

  it('keeps exactly one blank paragraph for list -> blank line -> table', () => {
    expect(typed(`- 箇条書き\n\n${tableText}`)).toBe('箇条書き\n\n項目\t状態\nA\t完了');
  });

  it('adds no blank paragraph for text directly followed by a table', () => {
    expect(typed(`本文です。\n${tableText}`)).toBe('本文です。\n項目\t状態\nA\t完了');
  });

  it('never presses Enter right before insertTable', () => {
    const plan = buildPlan(`本文\n\n![図](img:1)\n${tableText}`, tokenizer, {
      seed: 7,
      enableFormatting: true,
    });
    const idx = plan.events.findIndex((e) => e.action?.kind === 'insertTable');
    expect(plan.events[idx - 1]?.key).not.toBe('Enter');
  });
});
