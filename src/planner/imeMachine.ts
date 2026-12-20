import { toFullwidthAscii } from './normalize';
import { GEMINABLE_CONSONANTS, type RomajiStep } from './romaji';
import type { PendingLatinDisplay } from './schema';

/**
 * Complete romaji -> hiragana table covering Kunrei, Hepburn, x/l small kana,
 * extended foreign sounds, and Japanese IME punctuation.
 */
const ROMAJI_TO_KANA: Record<string, string> = {
  // Vowels
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  // K / G
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  kya: 'きゃ', kyi: 'きぃ', kyu: 'きゅ', kye: 'きぇ', kyo: 'きょ',
  gya: 'ぎゃ', gyi: 'ぎぃ', gyu: 'ぎゅ', gye: 'ぎぇ', gyo: 'ぎょ',
  qa: 'くぁ', qi: 'くぃ', qe: 'くぇ', qo: 'くぉ',
  // S / Z / J
  sa: 'さ', si: 'し', shi: 'し', su: 'す', se: 'せ', so: 'そ',
  za: 'ざ', zi: 'じ', ji: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  sya: 'しゃ', sha: 'しゃ', syi: 'しぃ', syu: 'しゅ', shu: 'しゅ', sye: 'しぇ', she: 'しぇ', syo: 'しょ', sho: 'しょ',
  zya: 'じゃ', ja: 'じゃ', jya: 'じゃ', zyi: 'じぃ', jyi: 'じぃ', zyu: 'じゅ', ju: 'じゅ', jyu: 'じゅ', zye: 'じぇ', je: 'じぇ', jye: 'じぇ', zyo: 'じょ', jo: 'じょ', jyo: 'じょ',
  // T / D / C
  ta: 'た', ti: 'ち', chi: 'ち', tu: 'つ', tsu: 'つ', te: 'て', to: 'と',
  da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  tya: 'ちゃ', cha: 'ちゃ', cya: 'ちゃ', tyi: 'ちぃ', cyi: 'ちぃ', tyu: 'ちゅ', chu: 'ちゅ', cyu: 'ちゅ', tye: 'ちぇ', che: 'ちぇ', cye: 'ちぇ', tyo: 'ちょ', cho: 'ちょ', cyo: 'ちょ',
  dya: 'ぢゃ', dyi: 'ぢぃ', dyu: 'ぢゅ', dye: 'ぢぇ', dyo: 'ぢょ',
  thi: 'てぃ', thu: 'てゅ', dhi: 'でぃ', dhu: 'でゅ',
  twu: 'とぅ', dwu: 'どぅ',
  tsa: 'つぁ', tsi: 'つぃ', tse: 'つぇ', tso: 'つぉ',
  // N
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  nya: 'にゃ', nyi: 'にぃ', nyu: 'にゅ', nye: 'にぇ', nyo: 'にょ',
  nn: 'ん', xn: 'ん',
  // H / F / B / P
  ha: 'は', hi: 'ひ', hu: 'ふ', fu: 'ふ', he: 'へ', ho: 'ほ',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  hya: 'ひゃ', hyi: 'ひぃ', hyu: 'ひゅ', hye: 'ひぇ', hyo: 'ひょ',
  bya: 'びゃ', byi: 'びぃ', byu: 'びゅ', bye: 'びぇ', byo: 'びょ',
  pya: 'ぴゃ', pyi: 'ぴぃ', pyu: 'ぴゅ', pye: 'ぴぇ', pyo: 'ぴょ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', fyu: 'ふゅ',
  // M
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  mya: 'みゃ', myi: 'みぃ', myu: 'みゅ', mye: 'みぇ', myo: 'みょ',
  // Y
  ya: 'や', yu: 'ゆ', yo: 'よ',
  // R
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  rya: 'りゃ', ryi: 'りぃ', ryu: 'りゅ', rye: 'りぇ', ryo: 'りょ',
  // W / V
  wa: 'わ', wi: 'うぃ', we: 'うぇ', who: 'うぉ', wyi: 'ゐ', wye: 'ゑ', wo: 'を',
  va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ', vyu: 'ゔゅ',
  // Small kana (x- and l-)
  xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ',
  la: 'ぁ', li: 'ぃ', lu: 'ぅ', le: 'ぇ', lo: 'ぉ',
  xtu: 'っ', xtsu: 'っ', ltu: 'っ', ltsu: 'っ',
  xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', xwa: 'ゎ',
  lya: 'ゃ', lyu: 'ゅ', lyo: 'ょ', lwa: 'ゎ',
  xka: 'ゕ', xke: 'ゖ', lka: 'ゕ', lke: 'ゖ',
  // IME Punctuation
  ',': '、',
  '.': '。',
  '-': 'ー',
  '[': '「',
  ']': '」',
  '/': '・',
};

const VALID_PREFIXES = new Set<string>();
for (const key of Object.keys(ROMAJI_TO_KANA)) {
  for (let len = 1; len < key.length; len++) {
    VALID_PREFIXES.add(key.slice(0, len));
  }
}

/**
 * Stateful romaji-to-hiragana composition simulator matching real Japanese IME display behavior.
 */
export class ImeStateMachine {
  private committedKana = '';
  private pending = '';
  private readonly pendingDisplay: PendingLatinDisplay;

  constructor(pendingDisplay: PendingLatinDisplay = 'halfwidth') {
    this.pendingDisplay = pendingDisplay;
  }

  /** Returns the current visible composition text (resolved kana + pending latin). */
  getDisplayText(): string {
    if (!this.pending) return this.committedKana;
    const shownPending =
      this.pendingDisplay === 'fullwidth'
        ? toFullwidthAscii(this.pending)
        : this.pending;
    return this.committedKana + shownPending;
  }

  getPending(): string {
    return this.pending;
  }

  /** Feeds a single RomajiStep and returns the updated display text. */
  feed(step: RomajiStep): string {
    if (step.literal) {
      this.flushPendingN();
      if (this.pending) {
        this.committedKana += this.pending;
        this.pending = '';
      }
      this.committedKana += step.key;
      return this.getDisplayText();
    }

    const ch = step.key.toLowerCase();

    // Handle pending 'n' followed by a non-vowel/non-y/non-n character -> emit 'ん'
    if (
      this.pending === 'n' &&
      ch !== 'a' &&
      ch !== 'i' &&
      ch !== 'u' &&
      ch !== 'e' &&
      ch !== 'o' &&
      ch !== 'y' &&
      ch !== 'n'
    ) {
      this.committedKana += 'ん';
      this.pending = '';
    }

    // Handle gemination (doubled consonant like tt, kk, ss, cc, jj) -> emit 'っ' and keep consonant
    if (
      this.pending.length === 1 &&
      this.pending === ch &&
      GEMINABLE_CONSONANTS.has(ch)
    ) {
      this.committedKana += 'っ';
      this.pending = ch;
      return this.getDisplayText();
    }

    const candidate = this.pending + ch;

    if (candidate in ROMAJI_TO_KANA) {
      this.committedKana += ROMAJI_TO_KANA[candidate];
      this.pending = '';
      return this.getDisplayText();
    }

    if (VALID_PREFIXES.has(candidate)) {
      this.pending = candidate;
      return this.getDisplayText();
    }

    // Candidate cannot extend to any valid kana: flush previous pending and retry `ch` alone
    if (this.pending) {
      this.committedKana += this.pending;
      this.pending = '';
      if (ch in ROMAJI_TO_KANA) {
        this.committedKana += ROMAJI_TO_KANA[ch];
        return this.getDisplayText();
      }
      if (VALID_PREFIXES.has(ch)) {
        this.pending = ch;
        return this.getDisplayText();
      }
    }

    this.committedKana += ch;
    return this.getDisplayText();
  }

  /** Simulates pressing Backspace while composing (useful for future typo simulation). */
  backspace(): string {
    if (this.pending.length > 0) {
      this.pending = this.pending.slice(0, -1);
    } else if (this.committedKana.length > 0) {
      this.committedKana = this.committedKana.slice(0, -1);
    }
    return this.getDisplayText();
  }

  /** Flushes trailing single 'n' to 'ん' if needed at end of composition. */
  flushPendingN(): string {
    if (this.pending === 'n') {
      this.committedKana += 'ん';
      this.pending = '';
    }
    return this.getDisplayText();
  }
}

/**
 * Generates the step-by-step composition snapshots for a sequence of RomajiSteps.
 */
export function simulateCompositionSteps(
  steps: RomajiStep[],
  pendingDisplay: PendingLatinDisplay = 'halfwidth',
): string[] {
  const machine = new ImeStateMachine(pendingDisplay);
  const snapshots: string[] = [];
  for (const step of steps) {
    snapshots.push(machine.feed(step));
  }
  if (machine.getPending() === 'n') {
    snapshots.push(machine.flushPendingN());
  }
  return snapshots;
}
