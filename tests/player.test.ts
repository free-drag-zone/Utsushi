import { resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadNodeTokenizer } from '../src/dict/loader.node';
import type { TokenizerAdapter } from '../src/dict/types';
import { normalizeLineEndings } from '../src/planner/normalize';
import { buildPlan } from '../src/planner/planner';
import { Player } from '../src/player/player';
import { MockEditorTransport } from '../src/player/transport';

let tokenizer: TokenizerAdapter;

beforeAll(async () => {
  const dictDir = resolve(import.meta.dirname, '..', 'public', 'dict');
  tokenizer = await loadNodeTokenizer(dictDir);
}, 30_000);

afterEach(() => {
  vi.useRealTimers();
});

describe('Player with MockEditorTransport', () => {
  it('plays a complete Japanese/English manuscript and matches expected text exactly', async () => {
    vi.useFakeTimers();
    const text = '私の名前はUtsushiです。\n今日は東京でテストをします。';
    const plan = buildPlan(text, tokenizer, { seed: 101, preset: 'fast' });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe(normalizeLineEndings(text));
  });

  it('cancels active composition on pause and resumes cleanly from unit start without text corruption', async () => {
    vi.useFakeTimers();
    const text = '最初の文章です。次の文章を続けます。';
    const plan = buildPlan(text, tokenizer, { seed: 202, preset: 'normal', maxBunsetsuPerUnit: 1 });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    // Start playback and advance into the middle of an active composition
    const startPromise = player.start(plan, 0);
    await vi.advanceTimersByTimeAsync(500);

    // Pause while composing
    await player.pause('テスト一時停止');
    await startPromise;

    expect(player.getSnapshot().phase).toBe('paused');
    expect(transport.composingText).toBe(''); // composition must be cancelled!

    // Resume and finish
    const resumePromise = player.resume();
    await vi.runAllTimersAsync();
    await resumePromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe(normalizeLineEndings(text));
  });

  it('cancels active composition on stop so no uncommitted hiragana leaks into buffer', async () => {
    vi.useFakeTimers();
    const text = '日本語変換テスト';
    const plan = buildPlan(text, tokenizer, { seed: 303, preset: 'slow' });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const startPromise = player.start(plan, 0);
    await vi.advanceTimersByTimeAsync(600);
    expect(transport.composingText.length).toBeGreaterThan(0);

    await player.stop();
    await startPromise;

    expect(player.getSnapshot().phase).toBe('stopped');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe('');
  });

  it('emits an explicit warning when debugger detaches mid-composition', async () => {
    vi.useFakeTimers();
    const text = '変換中切断テスト';
    const plan = buildPlan(text, tokenizer, { seed: 404, preset: 'slow' });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const startPromise = player.start(plan, 0);
    await vi.advanceTimersByTimeAsync(600);
    expect(player.getSnapshot().hasActiveComposition).toBe(true);

    player.handleUnexpectedDetach('canceled_by_user');
    await startPromise;

    const snap = player.getSnapshot();
    expect(snap.phase).toBe('stopped');
    expect(snap.warningMessage).toContain('変換中の文字');
  });

  it('executes paragraphStyle and textColor format actions cleanly via transport', async () => {
    vi.useFakeTimers();
    const manuscript = '## 見出し\n### 黒見出し\n本文です。';
    const plan = buildPlan(manuscript, tokenizer, {
      seed: 505,
      preset: 'fast',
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

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.committedText).toBe('見出し\n黒見出し\n本文です。');
    expect(transport.appliedActions).toEqual([
      { kind: 'paragraphStyle', style: 'heading2' },
      { kind: 'paragraphStyle', style: 'heading3' },
      { kind: 'textColor', color: '#000000', scope: 'backwardChars', charCount: 4 },
    ]);
  });

  it('executes Heading + Markdown table + Body manuscript cleanly via transport', async () => {
    vi.useFakeTimers();
    const manuscript = [
      '## 実験結果',
      '| 項目 | 値 | 判定 |',
      '| --- | --- | --- |',
      '| 平均 | 10 | {color:#38761d}良{/color} |',
      '以上です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 606,
      preset: 'fast',
      enableFormatting: true,
      tableHeaderBold: true,
    });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe('実験結果\n項目\t値\t判定\n平均\t10\t良\n以上です。');
    expect(transport.appliedActions).toEqual([
      { kind: 'paragraphStyle', style: 'heading2' },
      { kind: 'insertTable', rows: 2, cols: 3 },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 1 },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'tableNextCell', isRowBreak: true },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textColor', color: '#38761d', scope: 'backwardChars', charCount: 1 },
      { kind: 'textColor', color: '#000000', scope: 'cursor' },
      { kind: 'exitTable', followedByBlock: true },
    ]);
  });

  it('executes textAlign and cellBgColor actions in order via transport', async () => {
    vi.useFakeTimers();
    const manuscript = [
      '#! {align:center}実験レポート',
      '{align:right}2026年12月18日',
      '| 項目 | 数値 |',
      '| :--- | ---: |',
      '| {rowbg:#efefef}合計 | {bg:#d9ead3}100 |',
      '以上です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 707,
      preset: 'fast',
      enableFormatting: true,
      tableHeaderBold: true,
      tableHeaderAlign: 'center',
      tableHeaderBgColor: '#cfe2f3',
    });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe('実験レポート\n2026年12月18日\n項目\t数値\n合計\t100\n以上です。');
    expect(transport.appliedActions).toEqual([
      { kind: 'paragraphStyle', style: 'title' },
      { kind: 'textAlign', align: 'center' },
      { kind: 'textAlign', align: 'right' },
      { kind: 'textAlign', align: 'left' },
      { kind: 'insertTable', rows: 2, cols: 2 },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'textAlign', align: 'center' },
      { kind: 'cellBgColor', color: '#cfe2f3' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'textAlign', align: 'center' },
      { kind: 'cellBgColor', color: '#cfe2f3' },
      { kind: 'tableNextCell', isRowBreak: true },
      { kind: 'cellBgColor', color: '#efefef' },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'textAlign', align: 'right' },
      { kind: 'cellBgColor', color: '#d9ead3' },
      { kind: 'exitTable', followedByBlock: true },
    ]);
  });

  it('executes Heading + Image + Table + Body manuscript cleanly via transport', async () => {
    vi.useFakeTimers();
    const manuscript = [
      '## 実験図',
      '{align:center}![図1](img:1)',
      '| 項目 | 値 |',
      '| --- | --- |',
      '| 平均 | 10 |',
      '以上です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 808,
      preset: 'fast',
      enableFormatting: true,
      tableHeaderBold: true,
    });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe('実験図\n\n項目\t値\n平均\t10\n以上です。');
    expect(transport.appliedActions).toEqual([
      { kind: 'paragraphStyle', style: 'heading2' },
      { kind: 'textAlign', align: 'center' },
      { kind: 'insertImage', imageId: 'img:1', alt: '図1' },
      { kind: 'textAlign', align: 'left' },
      { kind: 'insertTable', rows: 2, cols: 2 },
      { kind: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'bold', scope: 'backwardChars', charCount: 1 },
      { kind: 'tableNextCell', isRowBreak: true },
      { kind: 'tableNextCell', isRowBreak: false },
      { kind: 'exitTable', followedByBlock: true },
    ]);
  });

  it('executes Phase D inline formatting and nested lists followed by body text cleanly via transport', async () => {
    vi.useFakeTimers();
    const manuscript = [
      '**{color:red}重要{/color}**な*斜体*と++下線++と~~取消~~、{size:16}大{/size}、{hl:#fff2cc}蛍光{/hl}です。',
      '- 親項目',
      '  - 子項目',
      '1. 番号項目',
      'まとめの本文です。',
    ].join('\n');

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 909,
      preset: 'fast',
      enableFormatting: true,
      defaultFontSize: 11,
    });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe(
      ['重要な斜体と下線と取消、大、蛍光です。', '親項目', '子項目', '番号項目', 'まとめの本文です。'].join(
        '\n',
      ),
    );
    expect(transport.appliedActions).toEqual([
      { kind: 'inlineFormat', style: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'textColor', color: '#cc0000', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'bold', scope: 'cursor' },
      { kind: 'textColor', color: '#000000', scope: 'cursor' },
      { kind: 'inlineFormat', style: 'italic', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'italic', scope: 'cursor' },
      { kind: 'inlineFormat', style: 'underline', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'underline', scope: 'cursor' },
      { kind: 'inlineFormat', style: 'strike', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'strike', scope: 'cursor' },
      { kind: 'fontSize', size: 16, scope: 'backwardChars', charCount: 1 },
      { kind: 'fontSize', size: 11, scope: 'cursor' },
      { kind: 'highlightColor', color: '#fff2cc', scope: 'backwardChars', charCount: 2 },
      { kind: 'highlightColor', color: null, scope: 'cursor' },
      { kind: 'listStart', listType: 'bullet' },
      { kind: 'listIndent', delta: 1 },
      { kind: 'listExit', lastIndent: 1, followedByBlock: true },
      { kind: 'listStart', listType: 'ordered' },
      { kind: 'listExit', lastIndent: 0, followedByBlock: true },
    ]);
  });

  it('executes Phase E links and comments (including nested styles) cleanly via transport', async () => {
    vi.useFakeTimers();
    const manuscript =
      '詳細は[**公式**サイト](https://example.com)と{comment:理由}{hl:#fff2cc}重要{/hl}{/comment}および{comment:要確認}対象テキスト{/comment}を参照。';

    const plan = buildPlan(manuscript, tokenizer, {
      seed: 1010,
      preset: 'fast',
      enableFormatting: true,
    });

    const transport = new MockEditorTransport();
    const player = new Player(transport, { now: () => Date.now() });

    const runPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await runPromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.composingText).toBe('');
    expect(transport.committedText).toBe('詳細は公式サイトと重要および対象テキストを参照。');
    expect(transport.appliedActions).toEqual([
      { kind: 'inlineFormat', style: 'bold', scope: 'backwardChars', charCount: 2 },
      { kind: 'inlineFormat', style: 'bold', scope: 'cursor' },
      { kind: 'insertLink', url: 'https://example.com', charCount: 5 },
      { kind: 'highlightColor', color: '#fff2cc', scope: 'backwardChars', charCount: 2 },
      { kind: 'addComment', comment: '理由', charCount: 2 },
      { kind: 'highlightColor', color: null, scope: 'cursor' },
      { kind: 'addComment', comment: '要確認', charCount: 6 },
    ]);
  });

  it('pauses with errorMessage on transport failure and recovers cleanly on resume (P1-2)', async () => {
    vi.useFakeTimers();
    const text = '最初の文です。次の文です。';
    const plan = buildPlan(text, tokenizer, { seed: 1101, preset: 'fast' });

    const transport = new MockEditorTransport();
    let failedOnce = false;
    const origCommit = transport.commit.bind(transport);
    transport.commit = async (t, profile, hasActive) => {
      if (!failedOnce) {
        failedOnce = true;
        throw new Error('一時的なCDPエラー');
      }
      return origCommit(t, profile, hasActive);
    };

    const player = new Player(transport, { now: () => Date.now() });
    const startPromise = player.start(plan, 0);
    await vi.runAllTimersAsync();
    await startPromise;

    const pausedSnap = player.getSnapshot();
    expect(pausedSnap.phase).toBe('paused');
    expect(pausedSnap.errorMessage).toContain('一時的なCDPエラー');
    expect(transport.composingText).toBe('');

    const resumePromise = player.resume();
    await vi.runAllTimersAsync();
    await resumePromise;

    const doneSnap = player.getSnapshot();
    expect(doneSnap.phase).toBe('completed');
    expect(doneSnap.errorMessage).toBeNull();
    expect(transport.committedText).toBe(normalizeLineEndings(text));
  });

  it('deduplicates concurrent pause calls without corrupting state (P1-3)', async () => {
    vi.useFakeTimers();
    const text = '並行ポーズのテストです。';
    const plan = buildPlan(text, tokenizer, { seed: 1102, preset: 'slow' });

    const transport = new MockEditorTransport();
    let cancelCalls = 0;
    const origCancel = transport.cancelComposition.bind(transport);
    transport.cancelComposition = async (profile) => {
      cancelCalls += 1;
      return origCancel(profile);
    };

    const player = new Player(transport, { now: () => Date.now() });
    const startPromise = player.start(plan, 0);
    await vi.advanceTimersByTimeAsync(500);

    await Promise.all([player.pause('理由1'), player.pause('理由2')]);
    await startPromise;

    expect(player.getSnapshot().phase).toBe('paused');
    expect(cancelCalls).toBe(1);

    const resumePromise = player.resume();
    await vi.runAllTimersAsync();
    await resumePromise;

    expect(player.getSnapshot().phase).toBe('completed');
    expect(transport.committedText).toBe(normalizeLineEndings(text));
  });
});
