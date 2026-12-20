import { katakanaToHiragana } from './normalize';
import type { RomajiStyle } from './schema';

export interface RomajiStep {
  /** Keystroke(s) fed into the IME state machine, or a literal passthrough string if `literal` is true. */
  key: string;
  literal?: boolean;
}

const DIGRAPH_KUNREI: Record<string, string> = {
  きゃ: 'kya', きぃ: 'kyi', きゅ: 'kyu', きぇ: 'kye', きょ: 'kyo',
  ぎゃ: 'gya', ぎぃ: 'gyi', ぎゅ: 'gyu', ぎぇ: 'gye', ぎょ: 'gyo',
  しゃ: 'sya', しぃ: 'syi', しゅ: 'syu', しぇ: 'sye', しょ: 'syo',
  じゃ: 'zya', じぃ: 'zyi', じゅ: 'zyu', じぇ: 'zye', じょ: 'zyo',
  ちゃ: 'tya', ちぃ: 'tyi', ちゅ: 'tyu', ちぇ: 'tye', ちょ: 'tyo',
  ぢゃ: 'dya', ぢぃ: 'dyi', ぢゅ: 'dyu', ぢぇ: 'dye', ぢょ: 'dyo',
  にゃ: 'nya', にぃ: 'nyi', にゅ: 'nyu', にぇ: 'nye', にょ: 'nyo',
  ひゃ: 'hya', ひぃ: 'hyi', ひゅ: 'hyu', ひぇ: 'hye', ひょ: 'hyo',
  びゃ: 'bya', びぃ: 'byi', びゅ: 'byu', びぇ: 'bye', びょ: 'byo',
  ぴゃ: 'pya', ぴぃ: 'pyi', ぴゅ: 'pyu', ぴぇ: 'pye', ぴょ: 'pyo',
  みゃ: 'mya', みぃ: 'myi', みゅ: 'myu', みぇ: 'mye', みょ: 'myo',
  りゃ: 'rya', りぃ: 'ryi', りゅ: 'ryu', りぇ: 'rye', りょ: 'ryo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo', ふゅ: 'fyu',
  うぃ: 'wi', うぇ: 'we', うぉ: 'who',
  ゔぁ: 'va', ゔぃ: 'vi', ゔぇ: 've', ゔぉ: 'vo', ゔゅ: 'vyu',
  てぃ: 'thi', てゅ: 'thu', でぃ: 'dhi', でゅ: 'dhu',
  とぅ: 'twu', どぅ: 'dwu',
  つぁ: 'tsa', つぃ: 'tsi', つぇ: 'tse', つぉ: 'tso',
  くぁ: 'qa', くぃ: 'qi', くぇ: 'qe', くぉ: 'qo',
};

const DIGRAPH_HEPBURN_OVERRIDES: Record<string, string> = {
  しゃ: 'sha', しゅ: 'shu', しぇ: 'she', しょ: 'sho',
  じゃ: 'ja', じゅ: 'ju', じぇ: 'je', じょ: 'jo',
  ちゃ: 'cha', ちゅ: 'chu', ちぇ: 'che', ちょ: 'cho',
};

const MONOGRAPH_KUNREI: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  さ: 'sa', し: 'si', す: 'su', せ: 'se', そ: 'so',
  ざ: 'za', じ: 'zi', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  た: 'ta', ち: 'ti', つ: 'tu', て: 'te', と: 'to',
  だ: 'da', ぢ: 'di', づ: 'du', で: 'de', ど: 'do',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'hu', へ: 'he', ほ: 'ho',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', ゐ: 'wyi', ゑ: 'wye', を: 'wo',
  ゔ: 'vu',
  ぁ: 'xa', ぃ: 'xi', ぅ: 'xu', ぇ: 'xe', ぉ: 'xo',
  っ: 'xtu', ゃ: 'xya', ゅ: 'xyu', ょ: 'xyo', ゎ: 'xwa',
  ゕ: 'xka', ゖ: 'xke',
  '、': ',', '。': '.', 'ー': '-', '「': '[', '」': ']', '・': '/',
};

const MONOGRAPH_HEPBURN_OVERRIDES: Record<string, string> = {
  し: 'shi',
  じ: 'ji',
  ち: 'chi',
  つ: 'tsu',
  ふ: 'fu',
};

export const GEMINABLE_CONSONANTS = new Set([
  'k', 'g', 's', 'z', 'j', 't', 'd', 'h', 'f', 'b', 'p', 'm', 'y', 'r', 'w', 'v', 'c', 'q',
]);

function lookupDigraph(pair: string, style: RomajiStyle): string | undefined {
  if (style === 'hepburn' && pair in DIGRAPH_HEPBURN_OVERRIDES) {
    return DIGRAPH_HEPBURN_OVERRIDES[pair];
  }
  return DIGRAPH_KUNREI[pair];
}

function lookupMonograph(ch: string, style: RomajiStyle): string | undefined {
  if (style === 'hepburn' && ch in MONOGRAPH_HEPBURN_OVERRIDES) {
    return MONOGRAPH_HEPBURN_OVERRIDES[ch];
  }
  return MONOGRAPH_KUNREI[ch];
}

function peekNextRomaji(hiragana: string, index: number, style: RomajiStyle): string | undefined {
  if (index >= hiragana.length) return undefined;
  if (index + 1 < hiragana.length) {
    const dig = lookupDigraph(hiragana.slice(index, index + 2), style);
    if (dig) return dig;
  }
  const ch = hiragana[index];
  if (ch === 'ん') return 'nn';
  return lookupMonograph(ch, style);
}

/**
 * Converts a hiragana/katakana reading string into a sequence of IME keystroke steps.
 * Any character outside the kana/punctuation table is emitted as a `literal` step so
 * nothing is ever silently dropped.
 */
export function readingToRomajiSteps(reading: string, style: RomajiStyle = 'kunrei'): RomajiStep[] {
  const hira = katakanaToHiragana(reading);
  const steps: RomajiStep[] = [];

  let i = 0;
  while (i < hira.length) {
    const ch = hira[i];

    // Sokuon (っ): geminate next consonant when valid, otherwise emit xtu
    if (ch === 'っ') {
      const nextRomaji = peekNextRomaji(hira, i + 1, style);
      const firstChar = nextRomaji?.[0];
      if (firstChar && GEMINABLE_CONSONANTS.has(firstChar) && hira[i + 1] !== 'っ') {
        steps.push({ key: firstChar });
      } else {
        for (const k of 'xtu') {
          steps.push({ key: k });
        }
      }
      i += 1;
      continue;
    }

    // Moraic nasal (ん): use 'n' before non-n/y/vowel consonants, 'nn' otherwise
    if (ch === 'ん') {
      const nextRomaji = peekNextRomaji(hira, i + 1, style);
      const nextFirst = nextRomaji?.[0];
      const needsDoubleN =
        !nextFirst ||
        nextFirst === 'a' ||
        nextFirst === 'i' ||
        nextFirst === 'u' ||
        nextFirst === 'e' ||
        nextFirst === 'o' ||
        nextFirst === 'n' ||
        nextFirst === 'y' ||
        !/^[a-z]$/.test(nextFirst);

      steps.push({ key: 'n' });
      if (needsDoubleN) {
        steps.push({ key: 'n' });
      }
      i += 1;
      continue;
    }

    // Try 2-char digraph first
    if (i + 1 < hira.length) {
      const pair = hira.slice(i, i + 2);
      const dig = lookupDigraph(pair, style);
      if (dig) {
        for (const k of dig) {
          steps.push({ key: k });
        }
        i += 2;
        continue;
      }
    }

    // Single kana or IME punctuation
    const mono = lookupMonograph(ch, style);
    if (mono) {
      for (const k of mono) {
        steps.push({ key: k });
      }
      i += 1;
      continue;
    }

    // Fallback passthrough for unknown symbols inside a reading
    steps.push({ key: ch, literal: true });
    i += 1;
  }

  return steps;
}

export function readingToRomajiString(reading: string, style: RomajiStyle = 'kunrei'): string {
  return readingToRomajiSteps(reading, style)
    .map((s) => s.key)
    .join('');
}
