import { describe, expect, it } from 'vitest';
import { ImeStateMachine, simulateCompositionSteps } from '../src/planner/imeMachine';
import { readingToRomajiSteps, readingToRomajiString } from '../src/planner/romaji';
import type { PendingLatinDisplay, RomajiStyle } from '../src/planner/schema';
import { IME_SYMBOL_READINGS } from '../src/planner/symbols';

const ALL_BASIC_AND_EXTENDED_KANA = [
  // Basic 50-on + dakuten + handakuten
  'あ', 'い', 'う', 'え', 'お',
  'か', 'き', 'く', 'け', 'こ', 'が', 'ぎ', 'ぐ', 'げ', 'ご',
  'さ', 'し', 'す', 'せ', 'そ', 'ざ', 'じ', 'ず', 'ぜ', 'ぞ',
  'た', 'ち', 'つ', 'て', 'と', 'だ', 'ぢ', 'づ', 'で', 'ど',
  'な', 'に', 'ぬ', 'ね', 'の',
  'は', 'ひ', 'ふ', 'へ', 'ほ', 'ば', 'び', 'ぶ', 'べ', 'ぼ', 'ぱ', 'ぴ', 'ぷ', 'ぺ', 'ぽ',
  'ま', 'み', 'む', 'め', 'も',
  'や', 'ゆ', 'よ',
  'ら', 'り', 'る', 'れ', 'ろ',
  'わ', 'ゐ', 'ゑ', 'を', 'ん', 'ゔ',
  // Small kana standalone
  'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ', 'っ', 'ゃ', 'ゅ', 'ょ', 'ゎ', 'ゕ', 'ゖ',
  // Digraphs (拗音 & 外来音)
  'きゃ', 'きぃ', 'きゅ', 'きぇ', 'きょ',
  'ぎゃ', 'ぎぃ', 'ぎゅ', 'ぎぇ', 'ぎょ',
  'しゃ', 'しぃ', 'しゅ', 'しぇ', 'しょ',
  'じゃ', 'じぃ', 'じゅ', 'じぇ', 'じょ',
  'ちゃ', 'ちぃ', 'ちゅ', 'ちぇ', 'ちょ',
  'ぢゃ', 'ぢぃ', 'ぢゅ', 'ぢぇ', 'ぢょ',
  'にゃ', 'にぃ', 'にゅ', 'にぇ', 'にょ',
  'ひゃ', 'ひぃ', 'ひゅ', 'ひぇ', 'ひょ',
  'びゃ', 'びぃ', 'びゅ', 'びぇ', 'びょ',
  'ぴゃ', 'ぴぃ', 'ぴゅ', 'ぴぇ', 'ぴょ',
  'みゃ', 'みぃ', 'みゅ', 'みぇ', 'みょ',
  'りゃ', 'りぃ', 'りゅ', 'りぇ', 'りょ',
  'ふぁ', 'ふぃ', 'ふぇ', 'ふぉ', 'ふゅ',
  'うぃ', 'うぇ', 'うぉ',
  'ゔぁ', 'ゔぃ', 'ゔぇ', 'ゔぉ', 'ゔゅ',
  'てぃ', 'てゅ', 'でぃ', 'でゅ',
  'とぅ', 'どぅ',
  'つぁ', 'つぃ', 'つぇ', 'つぉ',
  'くぁ', 'くぃ', 'くぇ', 'くぉ',
  // IME punctuation
  '、', '。', 'ー', '「', '」', '・',
];

const TRICKY_WORDS = [
  'かんこく',
  'ほん',
  'しんい',
  'きんようび',
  'あんない',
  'がっこう',
  'まっちゃ',
  'ざっし',
  'みっつ',
  'ばっじ',
  'わっふる',
  'あっ',
  'っあ',
  'っっ',
  'こんぴゅーたー',
  'ふぁいる',
  'ぱーてぃー',
  'ゔぁいおりん',
  'うぃんどう',
  'でゅある',
  'わたしのなまえは',
  '「てすと」、おわり。',
];

describe('romaji + IME state machine exhaustive round-trip', () => {
  const styles: RomajiStyle[] = ['kunrei', 'hepburn'];
  const displays: PendingLatinDisplay[] = ['halfwidth', 'fullwidth'];

  for (const style of styles) {
    for (const display of displays) {
      it(`round-trips every kana & digraph (${style}, ${display})`, () => {
        for (const kana of ALL_BASIC_AND_EXTENDED_KANA) {
          const steps = readingToRomajiSteps(kana, style);
          const snaps = simulateCompositionSteps(steps, display);
          expect(snaps.length).toBeGreaterThan(0);
          expect(snaps[snaps.length - 1], `failed for ${kana}`).toBe(kana);
        }
      });

      it(`round-trips tricky words with ん / っ / 外来音 (${style}, ${display})`, () => {
        for (const word of TRICKY_WORDS) {
          const steps = readingToRomajiSteps(word, style);
          const snaps = simulateCompositionSteps(steps, display);
          expect(snaps[snaps.length - 1], `failed for ${word}`).toBe(word);
        }
      });
    }
  }

  it('produces realistic incremental composition snapshots for かんこく', () => {
    const steps = readingToRomajiSteps('かんこく', 'kunrei');
    expect(readingToRomajiString('かんこく', 'kunrei')).toBe('kankoku');
    const snaps = simulateCompositionSteps(steps, 'halfwidth');
    expect(snaps).toEqual(['k', 'か', 'かn', 'かんk', 'かんこ', 'かんこk', 'かんこく']);
  });

  it('produces realistic incremental composition snapshots for がっこう', () => {
    const steps = readingToRomajiSteps('がっこう', 'kunrei');
    expect(readingToRomajiString('がっこう', 'kunrei')).toBe('gakkou');
    const snaps = simulateCompositionSteps(steps, 'halfwidth');
    expect(snaps).toEqual(['g', 'が', 'がk', 'がっk', 'がっこ', 'がっこう']);
  });

  it('supports fullwidth pending latin display', () => {
    const steps = readingToRomajiSteps('わた', 'kunrei');
    const snaps = simulateCompositionSteps(steps, 'fullwidth');
    expect(snaps).toEqual(['ｗ', 'わ', 'わｔ', 'わた']);
  });

  it('supports backspace inside IME state machine', () => {
    const m = new ImeStateMachine('halfwidth');
    m.feed({ key: 'w' });
    m.feed({ key: 'a' });
    m.feed({ key: 't' });
    expect(m.getDisplayText()).toBe('わt');
    expect(m.backspace()).toBe('わ');
    expect(m.backspace()).toBe('');
  });

  it('round-trips every IME_SYMBOL_READINGS entry cleanly without literal fallbacks', () => {
    for (const [symbol, reading] of Object.entries(IME_SYMBOL_READINGS)) {
      for (const style of styles) {
        const steps = readingToRomajiSteps(reading, style);
        expect(steps.some((s) => s.literal), `literal fallback for ${symbol} (${reading})`).toBe(false);
        const snaps = simulateCompositionSteps(steps, 'halfwidth');
        expect(snaps[snaps.length - 1], `mismatch for ${symbol} (${reading})`).toBe(reading);
      }
    }
  });
});
