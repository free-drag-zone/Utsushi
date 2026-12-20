import type { KuromojiToken, TokenizerAdapter } from '../dict/types';
import {
  type InlineSpan,
  normalizeHexColor,
  PARAGRAPH_STYLE_LABELS,
  parseFormattedBlocks,
  TEXT_ALIGN_LABELS,
} from './formatting';
import {
  katakanaToHiragana,
  normalizeForReading,
  splitGraphemes,
} from './normalize';
import { deriveUnitSeed, SeededRng } from './rng';
import type {
  FormatAction,
  InlineStyleKind,
  PlannerSettings,
  PlanUnit,
  ReadingSource,
  TextAlign,
} from './schema';
import { FULLWIDTH_DIRECT_SYMBOL_REGEX, lookupImeSymbolReading } from './symbols';

const INLINE_STYLE_LABELS: Record<InlineStyleKind, string> = {
  bold: '太字',
  italic: '斜体',
  underline: '下線',
  strike: '打ち消し線',
};

const IME_PUNCTUATION_SET = new Set(['、', '。', '「', '」', '・', 'ー']);
const BOUNDARY_PUNCTUATION_REGEX = /^[、。，．！？「」『』（）()［］【】〈〉《》・…―ー〜：；]$/;
const PURE_KANA_REGEX = /^[\u3041-\u3096\u30a1-\u30f6ー]+$/;
const PURE_HIRAGANA_REGEX = /^[\u3041-\u3096ー]+$/;
const ASCII_DIRECT_REGEX = /^[\x21-\x7e]+$/;

interface RawSegment {
  type: 'newline' | 'space' | 'direct' | 'japanese' | 'imeSymbol';
  text: string;
}

/**
 * Splits normalized text into lossless segments of newline, whitespace, ASCII direct runs,
 * IME-converted symbols (e.g. Greek letters, math symbols, arrows), and Japanese/non-ASCII runs.
 * Concatenating all segment texts always equals the input.
 */
export function splitRawSegments(normalizedText: string): RawSegment[] {
  const segments: RawSegment[] = [];
  // Matches: \n | spaces/tabs/fullwidth-space | visible ASCII runs | everything else
  const pattern = /(\n|[ \t\u3000]+|[\x21-\x7e]+|[^\n \t\u3000\x21-\x7e]+)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(normalizedText)) !== null) {
    const text = match[0];
    if (text === '\n') {
      segments.push({ type: 'newline', text });
    } else if (/^[ \t\u3000]+$/.test(text)) {
      segments.push({ type: 'space', text });
    } else if (ASCII_DIRECT_REGEX.test(text)) {
      segments.push({ type: 'direct', text });
    } else {
      let buf = '';
      for (const g of splitGraphemes(text)) {
        if (lookupImeSymbolReading(g) !== undefined) {
          if (buf.length > 0) {
            segments.push({ type: 'japanese', text: buf });
            buf = '';
          }
          segments.push({ type: 'imeSymbol', text: g });
        } else {
          buf += g;
        }
      }
      if (buf.length > 0) {
        segments.push({ type: 'japanese', text: buf });
      }
    }
  }
  return segments;
}

interface TokenWithReading {
  surface: string;
  reading: string;
  readingSource: ReadingSource;
  needsReview: boolean;
  pos: string;
  posDetail1: string;
  isPunctBoundary: boolean;
  isFallback: boolean;
}

function resolveTokenReading(token: KuromojiToken): TokenWithReading {
  const surface = token.surface_form;
  const pos = token.pos || '';
  const posDetail1 = token.pos_detail_1 || '';
  const isPunctBoundary =
    pos === '記号' ||
    BOUNDARY_PUNCTUATION_REGEX.test(surface) ||
    FULLWIDTH_DIRECT_SYMBOL_REGEX.test(surface);

  // Known IME punctuation (、 。 「 」 ・ ー)
  if (surface.length === 1 && IME_PUNCTUATION_SET.has(surface)) {
    return {
      surface,
      reading: surface,
      readingSource: 'dict',
      needsReview: false,
      pos,
      posDetail1,
      isPunctBoundary: surface !== 'ー',
      isFallback: false,
    };
  }

  // Other symbols (brackets, ？, ！, emojis, etc.) -> fallback
  if (isPunctBoundary) {
    return {
      surface,
      reading: '',
      readingSource: 'none',
      needsReview: false,
      pos,
      posDetail1,
      isPunctBoundary: true,
      isFallback: true,
    };
  }

  // Always prefer `reading` over `pronunciation` (A4: 東京 -> トウキョウ, 助詞ハ -> ハ)
  const rawReading = token.reading;
  if (rawReading && rawReading !== '*') {
    return {
      surface,
      reading: katakanaToHiragana(rawReading),
      readingSource: 'dict',
      needsReview: false,
      pos,
      posDetail1,
      isPunctBoundary: false,
      isFallback: false,
    };
  }

  // Unknown token in dictionary, but pure kana (e.g. modern katakana words)
  const nfcSurface = normalizeForReading(surface);
  if (PURE_KANA_REGEX.test(nfcSurface)) {
    return {
      surface,
      reading: katakanaToHiragana(nfcSurface),
      readingSource: PURE_HIRAGANA_REGEX.test(nfcSurface) ? 'none' : 'dict',
      needsReview: false,
      pos,
      posDetail1,
      isPunctBoundary: false,
      isFallback: false,
    };
  }

  // Unknown kanji / special char -> safe fallback + flag for user review
  return {
    surface,
    reading: '',
    readingSource: 'unknown',
    needsReview: true,
    pos,
    posDetail1,
    isPunctBoundary: false,
    isFallback: true,
  };
}

function attachesBackward(tok: TokenWithReading, prev: TokenWithReading): boolean {
  if (tok.isPunctBoundary || tok.isFallback || prev.isPunctBoundary || prev.isFallback) {
    return false;
  }
  if (tok.pos === '助詞' || tok.pos === '助動詞') {
    return true;
  }
  if (tok.posDetail1 === '接尾' || tok.posDetail1 === '非自立') {
    return true;
  }
  // Compound nouns stay in the same bunsetsu
  if (tok.pos === '名詞' && prev.pos === '名詞' && tok.posDetail1 !== '代名詞') {
    return true;
  }
  return false;
}

interface BunsetsuGroup {
  tokens: TokenWithReading[];
  surface: string;
  reading: string;
  readingSource: ReadingSource;
  needsReview: boolean;
  kind: 'ime' | 'punct' | 'fallback';
}

function groupIntoBunsetsu(tokens: TokenWithReading[]): BunsetsuGroup[] {
  const groups: BunsetsuGroup[] = [];
  let pendingPrefixes: TokenWithReading[] = [];

  const flushPendingPrefixesAsOwn = () => {
    if (pendingPrefixes.length === 0) return;
    groups.push(makeGroup(pendingPrefixes));
    pendingPrefixes = [];
  };

  for (const tok of tokens) {
    if (tok.isPunctBoundary || tok.isFallback) {
      flushPendingPrefixesAsOwn();
      groups.push(makeGroup([tok]));
      continue;
    }

    if (tok.pos === '接頭詞') {
      pendingPrefixes.push(tok);
      continue;
    }

    if (pendingPrefixes.length > 0) {
      groups.push(makeGroup([...pendingPrefixes, tok]));
      pendingPrefixes = [];
      continue;
    }

    const prevGroup = groups[groups.length - 1];
    if (prevGroup && prevGroup.kind === 'ime') {
      const prevTok = prevGroup.tokens[prevGroup.tokens.length - 1];
      if (attachesBackward(tok, prevTok)) {
        prevGroup.tokens.push(tok);
        prevGroup.surface += tok.surface;
        prevGroup.reading += tok.reading;
        prevGroup.needsReview = prevGroup.needsReview || tok.needsReview;
        continue;
      }
    }

    groups.push(makeGroup([tok]));
  }

  flushPendingPrefixesAsOwn();
  return groups;
}

function makeGroup(tokens: TokenWithReading[]): BunsetsuGroup {
  const surface = tokens.map((t) => t.surface).join('');
  const reading = tokens.map((t) => t.reading).join('');
  const first = tokens[0];
  const isFallback = tokens.some((t) => t.isFallback);
  const isPunct = tokens.length === 1 && first.isPunctBoundary && !isFallback;
  const kind: 'ime' | 'punct' | 'fallback' = isFallback
    ? 'fallback'
    : isPunct
      ? 'punct'
      : 'ime';
  const readingSource: ReadingSource = isFallback
    ? first.readingSource
    : tokens.some((t) => t.readingSource === 'dict')
      ? 'dict'
      : 'none';

  return {
    tokens,
    surface,
    reading,
    readingSource,
    needsReview: tokens.some((t) => t.needsReview),
    kind,
  };
}

/**
 * Segments normalized manuscript text into PlanUnits using kuromoji tokens,
 * bunsetsu merging rules, and optional paragraph style / text color format actions.
 */
export function buildUnits(
  rawText: string,
  tokenizer: TokenizerAdapter,
  settings: PlannerSettings,
  readingOverrides?: Record<number, string>,
): PlanUnit[] {
  const units: PlanUnit[] = [];
  let nextId = 0;

  const pushUnit = (unit: Omit<PlanUnit, 'id'>) => {
    const id = nextId++;
    const override = readingOverrides?.[id];
    if (unit.kind !== 'format' && override !== undefined && override.trim().length > 0) {
      units.push({
        ...unit,
        id,
        kind: 'ime',
        reading: katakanaToHiragana(override.trim()),
        readingSource: 'user',
        needsReview: false,
      });
    } else {
      units.push({ ...unit, id });
    }
  };

  const pushFormatUnit = (label: string, action: FormatAction) => {
    pushUnit({
      surface: label,
      expected: '',
      reading: '',
      readingSource: 'none',
      needsReview: false,
      kind: 'format',
      action,
    });
  };

  const appendTextUnits = (text: string) => {
    if (text.length === 0) return;
    const segments = splitRawSegments(text);
    let prevTrailingDigits: string | null = null;
    for (const seg of segments) {
      if (seg.type === 'newline') {
        prevTrailingDigits = null;
        pushUnit({
          surface: '\n',
          expected: '\n',
          reading: '',
          readingSource: 'none',
          needsReview: false,
          kind: 'newline',
        });
        continue;
      }

      if (seg.type === 'space') {
        prevTrailingDigits = null;
        pushUnit({
          surface: seg.text,
          expected: seg.text,
          reading: '',
          readingSource: 'none',
          needsReview: false,
          kind: 'space',
        });
        continue;
      }

      if (seg.type === 'direct') {
        const digitMatch = seg.text.match(/(\d+)$/);
        prevTrailingDigits = digitMatch ? digitMatch[1] : null;
        pushUnit({
          surface: seg.text,
          expected: seg.text,
          reading: '',
          readingSource: 'none',
          needsReview: false,
          kind: 'direct',
        });
        continue;
      }

      if (seg.type === 'imeSymbol') {
        prevTrailingDigits = null;
        pushUnit({
          surface: seg.text,
          expected: seg.text,
          reading: lookupImeSymbolReading(seg.text) ?? '',
          readingSource: 'dict',
          needsReview: false,
          kind: 'ime',
        });
        continue;
      }

      // Japanese / non-ASCII segment
      // If immediately preceded by ASCII digits (e.g. "2026" + "年", "12" + "月", "18" + "日", "5" + "人"),
      // pass the digits as context to kuromoji so IPADIC selects counter readings (ネン / ニチ / ニン)
      // instead of standalone noun readings (トシ / ヒ / ヒト).
      const leadingDigits = prevTrailingDigits;
      prevTrailingDigits = null;

      let kuromojiTokens: KuromojiToken[];
      if (leadingDigits) {
        const contextual = tokenizer.tokenize(leadingDigits + seg.text);
        let consumed = '';
        let dropCount = 0;
        while (dropCount < contextual.length && consumed.length < leadingDigits.length) {
          consumed += contextual[dropCount].surface_form;
          dropCount += 1;
        }
        if (consumed === leadingDigits) {
          kuromojiTokens = contextual.slice(dropCount);
        } else {
          kuromojiTokens = tokenizer.tokenize(seg.text);
        }
      } else {
        kuromojiTokens = tokenizer.tokenize(seg.text);
      }

      const reconstructed = kuromojiTokens.map((t) => t.surface_form).join('');
      if (reconstructed !== seg.text) {
        // Defensive fallback if tokenizer ever alters or drops characters
        pushUnit({
          surface: seg.text,
          expected: seg.text,
          reading: '',
          readingSource: 'unknown',
          needsReview: true,
          kind: 'fallback',
        });
        continue;
      }

      // IPADIC has no suffix entry for 月 -> ガツ after numbers 1..12 (returns ツキ); fix that cleanly.
      if (leadingDigits && kuromojiTokens.length > 0 && kuromojiTokens[0].surface_form === '月') {
        const numVal = Number(leadingDigits);
        if (Number.isInteger(numVal) && numVal >= 1 && numVal <= 12) {
          kuromojiTokens[0] = {
            ...kuromojiTokens[0],
            reading: 'ガツ',
          };
        }
      }

      // Fix well-known IPADIC compound/prefix misreadings:
      // 1) 誤 + Kanji noun (誤検出/誤入力/誤変換/誤作動/誤認識...): IPADIC tags 誤 as 動詞:アヤマ instead of 接頭詞:ゴ
      // 2) 直(タダシ) + 後/前 (リスト直後/直前): IPADIC reads 直 as proper noun タダシ instead of チョク
      // 3) 親(接頭詞:シン) + 項目/要素/Katakana tech nouns (親項目/親要素/親ノード...): kun-yomi オヤ
      const OYA_COMPOUND_NEXT = new Set([
        '項目',
        '要素',
        '画面',
        '会社',
        '元',
        '機',
        '器',
        '株',
        '側',
        '層',
        '階',
        '枠',
        '箱',
        '欄',
        '行',
        '列',
        '表',
        '図',
        '節',
        '章',
        '世代',
      ]);
      for (let i = 0; i < kuromojiTokens.length - 1; i++) {
        const cur = kuromojiTokens[i];
        const next = kuromojiTokens[i + 1];
        if (
          cur.surface_form === '誤' &&
          cur.reading === 'アヤマ' &&
          next.pos === '名詞' &&
          /^[\u4e00-\u9fff]/.test(next.surface_form)
        ) {
          kuromojiTokens[i] = { ...cur, pos: '接頭詞', reading: 'ゴ' };
        } else if (
          cur.surface_form === '直' &&
          (cur.reading === 'タダシ' || cur.reading === 'ナオ') &&
          (next.surface_form === '後' || next.surface_form === '前')
        ) {
          kuromojiTokens[i] = { ...cur, reading: 'チョク' };
          if (next.surface_form === '後' && next.reading === 'アト') {
            kuromojiTokens[i + 1] = { ...next, reading: 'ゴ' };
          }
        } else if (
          cur.surface_form === '親' &&
          cur.pos === '接頭詞' &&
          cur.reading === 'シン' &&
          (OYA_COMPOUND_NEXT.has(next.surface_form) || /^[ァ-ヶー]+$/.test(next.surface_form))
        ) {
          kuromojiTokens[i] = { ...cur, reading: 'オヤ' };
        }
      }

      const resolved: TokenWithReading[] = [];
      for (const token of kuromojiTokens) {
        if (token.surface_form.length > 1 && FULLWIDTH_DIRECT_SYMBOL_REGEX.test(token.surface_form)) {
          for (const ch of splitGraphemes(token.surface_form)) {
            resolved.push({
              surface: ch,
              reading: '',
              readingSource: 'none',
              needsReview: false,
              pos: '記号',
              posDetail1: '一般',
              isPunctBoundary: true,
              isFallback: true,
            });
          }
        } else {
          resolved.push(resolveTokenReading(token));
        }
      }
      const bunsetsuList = groupIntoBunsetsu(resolved);

      // Bundle 1..maxBunsetsuPerUnit consecutive `ime` bunsetsu groups up to maxReadingLength
      let idx = 0;
      while (idx < bunsetsuList.length) {
        const current = bunsetsuList[idx];
        if (current.kind !== 'ime') {
          pushUnit({
            surface: current.surface,
            expected: current.surface,
            reading: current.reading,
            readingSource: current.readingSource,
            needsReview: current.needsReview,
            kind: current.kind,
          });
          idx += 1;
          continue;
        }

        const rng = new SeededRng(deriveUnitSeed(settings.seed ^ 0x517cc1b7, nextId));
        const targetCount = rng.int(1, settings.maxBunsetsuPerUnit);

        let surface = current.surface;
        let reading = current.reading;
        let readingSource = current.readingSource;
        let needsReview = current.needsReview;
        let count = 1;

        while (
          count < targetCount &&
          idx + count < bunsetsuList.length
        ) {
          const nextGroup = bunsetsuList[idx + count];
          if (nextGroup.kind !== 'ime') break;
          if (reading.length + nextGroup.reading.length > settings.maxReadingLength) {
            break;
          }
          // Longer readings are progressively more likely to split naturally
          const splitProb = Math.min(0.65, (reading.length / settings.maxReadingLength) * 0.7);
          if (rng.next() < splitProb) {
            break;
          }
          surface += nextGroup.surface;
          reading += nextGroup.reading;
          if (nextGroup.readingSource === 'dict') readingSource = 'dict';
          needsReview = needsReview || nextGroup.needsReview;
          count += 1;
        }

        pushUnit({
          surface,
          expected: surface,
          reading,
          readingSource,
          needsReview,
          kind: 'ime',
        });
        idx += count;
      }
    }
  };

  const appendFormattedSpans = (
    spans: InlineSpan[],
    options: { resetColor: string; resetFontSize: number; skipResetAtEnd?: boolean },
  ) => {
    const { resetColor, resetFontSize, skipResetAtEnd } = options;
    const nonEmptySpans = spans
      .map((span) => ({ span, charCount: splitGraphemes(span.text).length }))
      .filter((entry) => entry.charCount > 0);

    let pendingLink: { url: string; charCount: number } | null = null;
    let pendingComment: { comment: string; charCount: number } | null = null;

    for (let sIdx = 0; sIdx < nonEmptySpans.length; sIdx++) {
      const { span, charCount } = nonEmptySpans[sIdx];
      const nextSpan = sIdx + 1 < nonEmptySpans.length ? nonEmptySpans[sIdx + 1].span : null;
      appendTextUnits(span.text);
      const emitReset = !(skipResetAtEnd && sIdx === nonEmptySpans.length - 1);

      const activeStyles: InlineStyleKind[] = [];
      if (span.bold) activeStyles.push('bold');
      if (span.italic) activeStyles.push('italic');
      if (span.underline) activeStyles.push('underline');
      if (span.strike) activeStyles.push('strike');

      // Defer cursor-level resets until after any `insertLink` / `addComment` on this span,
      // because those actions re-select backward and collapse with ArrowRight (which causes
      // Google Docs to re-inherit the span's highlight/color/bold if reset ran beforehand).
      const pendingResets: Array<{ label: string; action: FormatAction }> = [];

      for (const style of activeStyles) {
        const label = INLINE_STYLE_LABELS[style];
        pushFormatUnit(`${label}（${charCount}文字）`, {
          kind: 'inlineFormat',
          style,
          scope: 'backwardChars',
          charCount,
        });
        if (emitReset) {
          pendingResets.push({
            label: `${label}を解除`,
            action: {
              kind: 'inlineFormat',
              style,
              scope: 'cursor',
            },
          });
        }
      }

      if (span.color) {
        pushFormatUnit(`文字色 → ${span.color}（${charCount}文字）`, {
          kind: 'textColor',
          color: span.color,
          scope: 'backwardChars',
          charCount,
        });
        if (emitReset) {
          pendingResets.push({
            label: `文字色を戻す → ${resetColor}`,
            action: {
              kind: 'textColor',
              color: resetColor,
              scope: 'cursor',
            },
          });
        }
      }

      if (span.highlight) {
        pushFormatUnit(`ハイライト → ${span.highlight}（${charCount}文字）`, {
          kind: 'highlightColor',
          color: span.highlight,
          scope: 'backwardChars',
          charCount,
        });
        if (emitReset) {
          pendingResets.push({
            label: 'ハイライトを解除',
            action: {
              kind: 'highlightColor',
              color: null,
              scope: 'cursor',
            },
          });
        }
      }

      if (span.fontSize != null) {
        pushFormatUnit(`文字サイズ → ${span.fontSize}pt（${charCount}文字）`, {
          kind: 'fontSize',
          size: span.fontSize,
          scope: 'backwardChars',
          charCount,
        });
        if (emitReset) {
          pendingResets.push({
            label: `文字サイズを戻す → ${resetFontSize}pt`,
            action: {
              kind: 'fontSize',
              size: resetFontSize,
              scope: 'cursor',
            },
          });
        }
      }

      if (span.linkUrl) {
        if (pendingLink && pendingLink.url === span.linkUrl) {
          pendingLink.charCount += charCount;
        } else {
          pendingLink = { url: span.linkUrl, charCount };
        }
        if (!nextSpan || nextSpan.linkUrl !== span.linkUrl) {
          pushFormatUnit(`リンク → ${pendingLink.url}（${pendingLink.charCount}文字）`, {
            kind: 'insertLink',
            url: pendingLink.url,
            charCount: pendingLink.charCount,
          });
          pendingLink = null;
        }
      } else {
        pendingLink = null;
      }

      if (span.comment) {
        if (pendingComment && pendingComment.comment === span.comment) {
          pendingComment.charCount += charCount;
        } else {
          pendingComment = { comment: span.comment, charCount };
        }
        if (!nextSpan || nextSpan.comment !== span.comment) {
          const shortComment =
            pendingComment.comment.length > 18
              ? `${pendingComment.comment.slice(0, 18)}…`
              : pendingComment.comment;
          pushFormatUnit(`コメント → 「${shortComment}」`, {
            kind: 'addComment',
            comment: pendingComment.comment,
            charCount: pendingComment.charCount,
          });
          pendingComment = null;
        }
      } else {
        pendingComment = null;
      }

      for (const reset of pendingResets) {
        pushFormatUnit(reset.label, reset.action);
      }
    }
  };

  const blocks = parseFormattedBlocks(rawText, settings.enableFormatting);
  const normalDefaultColor =
    settings.enableFormatting && settings.styleColors.normal
      ? (normalizeHexColor(settings.styleColors.normal) ?? '#000000')
      : '#000000';
  const HEADING_DEFAULT_FONT_SIZE: Record<string, number> = {
    title: 26,
    subtitle: 15,
    heading1: 20,
    heading2: 16,
    heading3: 14,
    heading4: 12,
  };
  let activeNormalCursorColor: string | null = null;
  let activeNormalAlign: TextAlign = 'left';

  for (let blockIdx = 0; blockIdx < blocks.length; blockIdx++) {
    const block = blocks[blockIdx];

    if (block.type === 'table') {
      const { rows, colCount, colAligns, rowBgColors, colBgColors } = block;
      const headerBgColor = settings.tableHeaderBgColor
        ? normalizeHexColor(settings.tableHeaderBgColor)
        : null;
      // Ensure the paragraph hosting the table is left-aligned so alignment never leaks into/past the table
      if (activeNormalAlign !== 'left') {
        pushFormatUnit(`配置を戻す → ${TEXT_ALIGN_LABELS.left}`, {
          kind: 'textAlign',
          align: 'left',
        });
        activeNormalAlign = 'left';
      }
      pushFormatUnit(`表を挿入（${rows.length}×${colCount}）`, {
        kind: 'insertTable',
        rows: Math.min(20, rows.length),
        cols: colCount,
      });

      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < colCount; c++) {
          const cell = rows[r][c];
          const applyHeaderBold = r === 0 && settings.tableHeaderBold && cell.plainText.length > 0;
          // Strip inline bold on header cells when tableHeaderBold is active so we don't toggle bold ON then OFF
          const cellSpans = applyHeaderBold
            ? cell.spans.map((s) => (s.bold ? { ...s, bold: false } : s))
            : cell.spans;
          appendFormattedSpans(cellSpans, {
            resetColor: normalDefaultColor,
            resetFontSize: settings.defaultFontSize,
          });

          if (applyHeaderBold) {
            const charCount = splitGraphemes(cell.plainText).length;
            pushFormatUnit(`太字（${charCount}文字）`, {
              kind: 'bold',
              scope: 'backwardChars',
              charCount,
            });
          }

          const cellAlign =
            cell.align ?? (r === 0 ? settings.tableHeaderAlign : null) ?? colAligns[c] ?? null;
          if (cellAlign !== null && (cellAlign !== 'left' || cell.align === 'left')) {
            pushFormatUnit(`配置 → ${TEXT_ALIGN_LABELS[cellAlign]}`, {
              kind: 'textAlign',
              align: cellAlign,
            });
          }

          const rawCellBg =
            cell.bgColor ??
            rowBgColors[r] ??
            colBgColors[c] ??
            (r === 0 ? headerBgColor : null);
          const cellBg = rawCellBg ? normalizeHexColor(rawCellBg) : null;
          if (cellBg) {
            pushFormatUnit(`セル背景色 → ${cellBg}`, {
              kind: 'cellBgColor',
              color: cellBg,
            });
          }

          const isLastCell = r === rows.length - 1 && c === colCount - 1;
          if (!isLastCell) {
            const isRowBreak = c === colCount - 1;
            pushFormatUnit(isRowBreak ? '次の行へ（Tab）' : '次のセルへ（Tab）', {
              kind: 'tableNextCell',
              isRowBreak,
            });
          }
        }
      }

      const hasFollowingBlock = blockIdx < blocks.length - 1;
      pushFormatUnit(
        '表を抜ける（↓）',
        hasFollowingBlock ? { kind: 'exitTable', followedByBlock: true } : { kind: 'exitTable' },
      );
      activeNormalCursorColor = null;
      activeNormalAlign = 'left';
      continue;
    }

    if (block.type === 'image') {
      const imgAlign = block.align ?? settings.imageDefaultAlign ?? null;
      if (imgAlign !== null) {
        pushFormatUnit(`配置 → ${TEXT_ALIGN_LABELS[imgAlign]}`, {
          kind: 'textAlign',
          align: imgAlign,
        });
        activeNormalAlign = imgAlign;
      } else if (activeNormalAlign !== 'left') {
        pushFormatUnit(`配置を戻す → ${TEXT_ALIGN_LABELS.left}`, {
          kind: 'textAlign',
          align: 'left',
        });
        activeNormalAlign = 'left';
      }

      pushFormatUnit(`画像を挿入（${block.alt ? `${block.alt} / ` : ''}${block.imageId}）`, {
        kind: 'insertImage',
        imageId: block.imageId,
        alt: block.alt || undefined,
      });

      // Same as text lines: no Enter right before a table (Docs keeps the host paragraph above it)
      if (blockIdx < blocks.length - 1 && blocks[blockIdx + 1]?.type !== 'table') {
        pushUnit({
          surface: '\n',
          expected: '\n',
          reading: '',
          readingSource: 'none',
          needsReview: false,
          kind: 'newline',
        });
      }
      continue;
    }

    if (block.type === 'list') {
      const firstItem = block.items[0];
      pushFormatUnit(
        firstItem.listType === 'bullet' ? '箇条書きリストを開始' : '番号付きリストを開始',
        { kind: 'listStart', listType: firstItem.listType },
      );
      let currentIndent = 0;
      for (let idx = 0; idx < block.items.length; idx++) {
        const item = block.items[idx];
        if (idx > 0) {
          pushUnit({
            surface: '\n',
            expected: '\n',
            reading: '',
            readingSource: 'none',
            needsReview: false,
            kind: 'newline',
          });
          if (item.indent !== currentIndent) {
            const delta = item.indent - currentIndent;
            pushFormatUnit(
              delta > 0
                ? `リストをインデント（+${delta}）`
                : `リストのインデントを戻す（${delta}）`,
              { kind: 'listIndent', delta },
            );
            currentIndent = item.indent;
          }
        }
        appendFormattedSpans(item.spans, {
          resetColor: normalDefaultColor,
          resetFontSize: settings.defaultFontSize,
        });
        if (item.align) {
          pushFormatUnit(`配置 → ${TEXT_ALIGN_LABELS[item.align]}`, {
            kind: 'textAlign',
            align: item.align,
          });
          activeNormalAlign = item.align;
        } else if (activeNormalAlign !== 'left') {
          pushFormatUnit(`配置を戻す → ${TEXT_ALIGN_LABELS.left}`, {
            kind: 'textAlign',
            align: 'left',
          });
          activeNormalAlign = 'left';
        }
      }
      if (blockIdx < blocks.length - 1) {
        pushFormatUnit('リストを抜ける（Enter）', {
          kind: 'listExit',
          lastIndent: currentIndent,
          followedByBlock: true,
        });
      }
      activeNormalCursorColor = null;
      // Preserve activeNormalAlign from the final list item so following paragraphs reset to left if needed
      continue;
    }

    const line = block.line;
    const styleColorRaw = settings.enableFormatting ? settings.styleColors[line.style] : null;
    const styleColor = styleColorRaw ? normalizeHexColor(styleColorRaw) : null;
    const isStyledHeading = line.style !== 'normal';

    if (isStyledHeading && !line.hasInlineStyles) {
      // Natural human flow: type heading text -> apply style -> optionally recolor whole heading
      appendTextUnits(line.plainText);
      pushFormatUnit(`スタイル → ${PARAGRAPH_STYLE_LABELS[line.style]}`, {
        kind: 'paragraphStyle',
        style: line.style,
      });
      if (styleColor && line.plainText.length > 0) {
        const charCount = splitGraphemes(line.plainText).length;
        pushFormatUnit(`文字色 → ${styleColor}（${charCount}文字）`, {
          kind: 'textColor',
          color: styleColor,
          scope: 'backwardChars',
          charCount,
        });
      }
      if (line.align) {
        pushFormatUnit(`配置 → ${TEXT_ALIGN_LABELS[line.align]}`, {
          kind: 'textAlign',
          align: line.align,
        });
        activeNormalAlign = line.align;
      } else if (activeNormalAlign !== 'left') {
        pushFormatUnit(`配置を戻す → ${TEXT_ALIGN_LABELS.left}`, {
          kind: 'textAlign',
          align: 'left',
        });
        activeNormalAlign = 'left';
      }
      activeNormalCursorColor = null;
    } else if (isStyledHeading && line.hasInlineStyles) {
      // Heading with inline style tags: apply style first so inline styles are preserved
      pushFormatUnit(`スタイル → ${PARAGRAPH_STYLE_LABELS[line.style]}`, {
        kind: 'paragraphStyle',
        style: line.style,
      });
      if (styleColor) {
        pushFormatUnit(`文字色 → ${styleColor}`, {
          kind: 'textColor',
          color: styleColor,
          scope: 'cursor',
        });
      }
      const baseColor = styleColor ?? '#000000';
      appendFormattedSpans(line.spans, {
        resetColor: baseColor,
        resetFontSize: HEADING_DEFAULT_FONT_SIZE[line.style] ?? settings.defaultFontSize,
      });
      if (line.align) {
        pushFormatUnit(`配置 → ${TEXT_ALIGN_LABELS[line.align]}`, {
          kind: 'textAlign',
          align: line.align,
        });
        activeNormalAlign = line.align;
      } else if (activeNormalAlign !== 'left') {
        pushFormatUnit(`配置を戻す → ${TEXT_ALIGN_LABELS.left}`, {
          kind: 'textAlign',
          align: 'left',
        });
        activeNormalAlign = 'left';
      }
      activeNormalCursorColor = null;
    } else {
      // Normal paragraph
      if (line.align !== null) {
        pushFormatUnit(`配置 → ${TEXT_ALIGN_LABELS[line.align]}`, {
          kind: 'textAlign',
          align: line.align,
        });
        activeNormalAlign = line.align;
      } else if (activeNormalAlign !== 'left' && line.plainText.length > 0) {
        pushFormatUnit(`配置を戻す → ${TEXT_ALIGN_LABELS.left}`, {
          kind: 'textAlign',
          align: 'left',
        });
        activeNormalAlign = 'left';
      }
      if (styleColor && line.plainText.length > 0 && activeNormalCursorColor !== styleColor) {
        pushFormatUnit(`本文の文字色 → ${styleColor}`, {
          kind: 'textColor',
          color: styleColor,
          scope: 'cursor',
        });
        activeNormalCursorColor = styleColor;
      }
      const baseColor = styleColor ?? '#000000';
      appendFormattedSpans(line.spans, {
        resetColor: baseColor,
        resetFontSize: settings.defaultFontSize,
      });
      if (line.spans.some((s) => s.color !== null)) {
        activeNormalCursorColor = styleColor;
      }
    }

    // Google Docs inserts a table BELOW the paragraph holding the cursor and keeps that paragraph,
    // so pressing Enter right before `insertTable` would leave an extra empty paragraph above the table.
    const nextIsTable = blocks[blockIdx + 1]?.type === 'table';
    if (blockIdx < blocks.length - 1 && !nextIsTable) {
      pushUnit({
        surface: '\n',
        expected: '\n',
        reading: '',
        readingSource: 'none',
        needsReview: false,
        kind: 'newline',
      });
      if (isStyledHeading) {
        // Pressing Enter after a heading resets Google Docs back to Normal black text,
        // while alignment may still be inherited on the new line (kept in activeNormalAlign).
        activeNormalCursorColor = null;
      }
    }
  }

  return units;
}
