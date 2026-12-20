import { normalizeLineEndings } from './normalize';
import type { ListType, ParagraphStyle, TextAlign } from './schema';

export interface ColorPreset {
  name: string;
  label: string;
  hex: string;
}

/**
 * Built-in Google Docs 80-color palette hex codes (exact 1-click swatches in Docs).
 */
export const DOCS_COLOR_PRESETS: readonly ColorPreset[] = [
  { name: 'black', label: '黒', hex: '#000000' },
  { name: 'darkgray', label: '濃灰', hex: '#434343' },
  { name: 'gray', label: '灰', hex: '#666666' },
  { name: 'red', label: '赤', hex: '#cc0000' },
  { name: 'blue', label: '青', hex: '#1155cc' },
  { name: 'green', label: '緑', hex: '#38761d' },
  { name: 'orange', label: 'オレンジ', hex: '#e69138' },
  { name: 'purple', label: '紫', hex: '#674ea7' },
] as const;

/**
 * Built-in Google Docs 80-color palette pastel/light hex codes for table cell backgrounds.
 */
export const DOCS_BG_COLOR_PRESETS: readonly ColorPreset[] = [
  { name: 'lightgray', label: '薄いグレー', hex: '#efefef' },
  { name: 'gray', label: 'グレー', hex: '#d9d9d9' },
  { name: 'lightblue', label: '薄い青', hex: '#cfe2f3' },
  { name: 'lightgreen', label: '薄い緑', hex: '#d9ead3' },
  { name: 'lightyellow', label: '薄い黄', hex: '#fff2cc' },
  { name: 'lightred', label: '薄い赤', hex: '#f4cccc' },
  { name: 'lightpurple', label: '薄い紫', hex: '#d9d2e9' },
  { name: 'lightorange', label: '薄いオレンジ', hex: '#fce5cd' },
  { name: 'white', label: '白', hex: '#ffffff' },
] as const;

/**
 * Built-in Google Docs highlight color presets.
 */
export const DOCS_HIGHLIGHT_COLOR_PRESETS: readonly ColorPreset[] = [
  { name: 'lightyellow', label: '薄い黄', hex: '#fff2cc' },
  { name: 'yellow', label: '黄', hex: '#ffff00' },
  { name: 'lightgreen', label: '薄い緑', hex: '#d9ead3' },
  { name: 'lightblue', label: '薄い青', hex: '#cfe2f3' },
  { name: 'lightred', label: '薄い赤', hex: '#f4cccc' },
  { name: 'lightorange', label: '薄いオレンジ', hex: '#fce5cd' },
  { name: 'lightpurple', label: '薄い紫', hex: '#d9d2e9' },
  { name: 'lightgray', label: '薄いグレー', hex: '#efefef' },
] as const;

export const FONT_SIZE_PRESETS = [9, 10, 11, 12, 14, 16, 18, 20, 24] as const;

const NAMED_COLOR_MAP: Record<string, string> = {
  black: '#000000',
  黒: '#000000',
  darkgray: '#434343',
  濃灰: '#434343',
  gray: '#666666',
  grey: '#666666',
  灰: '#666666',
  red: '#cc0000',
  赤: '#cc0000',
  blue: '#1155cc',
  青: '#1155cc',
  green: '#38761d',
  緑: '#38761d',
  yellow: '#ffff00',
  黄: '#ffff00',
  orange: '#e69138',
  オレンジ: '#e69138',
  purple: '#674ea7',
  紫: '#674ea7',
  white: '#ffffff',
  白: '#ffffff',
  lightgray: '#efefef',
  lightgrey: '#efefef',
  薄灰: '#efefef',
  lightblue: '#cfe2f3',
  薄青: '#cfe2f3',
  lightgreen: '#d9ead3',
  薄緑: '#d9ead3',
  lightyellow: '#fff2cc',
  薄黄: '#fff2cc',
  lightred: '#f4cccc',
  薄赤: '#f4cccc',
  lightpurple: '#d9d2e9',
  薄紫: '#d9d2e9',
  lightorange: '#fce5cd',
  薄オレンジ: '#fce5cd',
};

export const PARAGRAPH_STYLE_LABELS: Record<ParagraphStyle, string> = {
  normal: '標準テキスト（本文）',
  title: 'タイトル',
  subtitle: 'サブタイトル',
  heading1: '見出し 1',
  heading2: '見出し 2',
  heading3: '見出し 3',
  heading4: '見出し 4',
};

export const TEXT_ALIGN_LABELS: Record<TextAlign, string> = {
  left: '左揃え',
  center: '中央揃え',
  right: '右揃え',
  justify: '両端揃え',
};

/**
 * Normalizes a color token (named color, #rgb, or #rrggbb) into canonical lowercase `#rrggbb`.
 * Returns null if invalid.
 */
export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed in NAMED_COLOR_MAP) {
    return NAMED_COLOR_MAP[trimmed];
  }
  const hex3 = trimmed.match(/^#([0-9a-f]{3})$/);
  if (hex3) {
    const [r, g, b] = hex3[1];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const hex6 = trimmed.match(/^#([0-9a-f]{6})$/);
  if (hex6) {
    return `#${hex6[1]}`;
  }
  return null;
}

export interface InlineSpan {
  text: string;
  /** Explicit inline color `#rrggbb`, or null to inherit the paragraph's color. */
  color: string | null;
  highlight?: string | null;
  fontSize?: number | null;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  linkUrl?: string | null;
  comment?: string | null;
}

export function spanHasInlineStyle(span: InlineSpan): boolean {
  return (
    span.color !== null ||
    span.highlight != null ||
    span.fontSize != null ||
    Boolean(span.bold) ||
    Boolean(span.italic) ||
    Boolean(span.underline) ||
    Boolean(span.strike) ||
    span.linkUrl != null ||
    span.comment != null
  );
}

export interface ParsedLine {
  style: ParagraphStyle;
  align: TextAlign | null;
  spans: InlineSpan[];
  plainText: string;
  hasInlineStyles: boolean;
}

export interface ParsedTableCell {
  spans: InlineSpan[];
  plainText: string;
  hasInlineStyles: boolean;
  align: TextAlign | null;
  bgColor: string | null;
  rowBgColor: string | null;
  colBgColor: string | null;
}

export interface ParsedListItem {
  listType: ListType;
  indent: number;
  spans: InlineSpan[];
  plainText: string;
  hasInlineStyles: boolean;
  align: TextAlign | null;
}

export type ParsedBlock =
  | { type: 'line'; line: ParsedLine }
  | {
      type: 'table';
      rows: ParsedTableCell[][];
      colCount: number;
      colAligns: (TextAlign | null)[];
      rowBgColors: (string | null)[];
      colBgColors: (string | null)[];
    }
  | {
      type: 'image';
      imageId: string;
      alt: string;
      align: TextAlign | null;
    }
  | {
      type: 'list';
      items: ParsedListItem[];
    };

const MAX_TABLE_COLS = 20;

const LINE_STYLE_PATTERNS: Array<{ regex: RegExp; style: ParagraphStyle }> = [
  { regex: /^##!\s+(.*)$/, style: 'subtitle' },
  { regex: /^#!\s+(.*)$/, style: 'title' },
  { regex: /^####\s+(.*)$/, style: 'heading4' },
  { regex: /^###\s+(.*)$/, style: 'heading3' },
  { regex: /^##\s+(.*)$/, style: 'heading2' },
  { regex: /^#\s+(.*)$/, style: 'heading1' },
];

const ALIGN_ALIAS_MAP: Record<string, TextAlign> = {
  left: 'left',
  左: 'left',
  center: 'center',
  中央: 'center',
  right: 'right',
  右: 'right',
  justify: 'justify',
  両端: 'justify',
};

const ALIGN_TAG_REGEX = /\{align:([^}]+)\}/gi;
const CELL_BG_TAG_REGEX = /\{(bg|rowbg|colbg):([^}]+)\}/gi;
const IMAGE_LINE_REGEX = /^!\[([^\]]*)\]\((img:[a-zA-Z0-9_-]+)\)$/;
const BULLET_LIST_REGEX = /^([ \t]*)[-*]\s+(.+)$/;
const ORDERED_LIST_REGEX = /^([ \t]*)\d+\.\s+(.+)$/;

function parseImageLine(
  rawLine: string,
): { imageId: string; alt: string; align: TextAlign | null } | null {
  const { text: withoutAlign, align } = extractAlignTags(rawLine);
  const trimmed = withoutAlign.trim();
  const match = trimmed.match(IMAGE_LINE_REGEX);
  if (!match) return null;
  return {
    imageId: match[2],
    alt: match[1].trim(),
    align,
  };
}

export function parseTextAlignToken(raw: string): TextAlign | null {
  return ALIGN_ALIAS_MAP[raw.trim().toLowerCase()] ?? null;
}

function extractAlignTags(text: string): { text: string; align: TextAlign | null } {
  let align: TextAlign | null = null;
  const cleaned = text.replace(ALIGN_TAG_REGEX, (full, rawToken: string) => {
    const parsed = parseTextAlignToken(rawToken);
    if (!parsed) return full;
    align = parsed;
    return '';
  });
  return { text: cleaned, align };
}

function extractCellBgTags(text: string): {
  text: string;
  bgColor: string | null;
  rowBgColor: string | null;
  colBgColor: string | null;
} {
  let bgColor: string | null = null;
  let rowBgColor: string | null = null;
  let colBgColor: string | null = null;

  const cleaned = text.replace(CELL_BG_TAG_REGEX, (full, rawKind: string, rawColor: string) => {
    const color = normalizeHexColor(rawColor);
    if (!color) return full;
    const kind = rawKind.toLowerCase();
    if (kind === 'bg') bgColor = color;
    else if (kind === 'rowbg') rowBgColor = color;
    else if (kind === 'colbg') colBgColor = color;
    return '';
  });

  return { text: cleaned, bgColor, rowBgColor, colBgColor };
}

interface InlineStyleContext {
  color: string | null;
  highlight?: string | null;
  fontSize?: number | null;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  linkUrl?: string | null;
  comment?: string | null;
}

function makeInlineSpan(text: string, ctx: InlineStyleContext): InlineSpan {
  const span: InlineSpan = { text, color: ctx.color };
  if (ctx.highlight) span.highlight = ctx.highlight;
  if (ctx.fontSize != null) span.fontSize = ctx.fontSize;
  if (ctx.bold) span.bold = true;
  if (ctx.italic) span.italic = true;
  if (ctx.underline) span.underline = true;
  if (ctx.strike) span.strike = true;
  if (ctx.linkUrl) span.linkUrl = ctx.linkUrl;
  if (ctx.comment) span.comment = ctx.comment;
  return span;
}

const LINK_URL_REGEX = /^(?:https?:\/\/|mailto:)\S+$/i;

function tryMatchMarkdownLinkAt(
  text: string,
  i: number,
  ctx: InlineStyleContext,
): { inner: string; nextPos: number; nextCtx: InlineStyleContext } | null {
  if (text[i] !== '[' || (i > 0 && text[i - 1] === '!')) {
    return null;
  }

  let bracketDepth = 1;
  let closeBracket = -1;
  for (let j = i + 1; j < text.length; j++) {
    if (text[j] === '[') {
      bracketDepth += 1;
    } else if (text[j] === ']') {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        closeBracket = j;
        break;
      }
    }
  }
  if (closeBracket === -1 || closeBracket === i + 1) return null;
  if (text[closeBracket + 1] !== '(') return null;

  let parenDepth = 1;
  let closeParen = -1;
  for (let k = closeBracket + 2; k < text.length; k++) {
    if (text[k] === '(') {
      parenDepth += 1;
    } else if (text[k] === ')') {
      parenDepth -= 1;
      if (parenDepth === 0) {
        closeParen = k;
        break;
      }
    }
  }
  if (closeParen === -1) return null;

  const rawUrl = text.slice(closeBracket + 2, closeParen).trim();
  if (!LINK_URL_REGEX.test(rawUrl)) return null;

  const label = text.slice(i + 1, closeBracket);
  if (label.length === 0) return null;

  return {
    inner: label,
    nextPos: closeParen + 1,
    nextCtx: { ...ctx, linkUrl: rawUrl },
  };
}

function findMatchingClosingTag(
  lowerText: string,
  contentStart: number,
  openPrefix: string,
  closeTag: string,
): { contentEnd: number; nextPos: number } | null {
  let depth = 1;
  let cursor = contentStart;
  while (cursor < lowerText.length) {
    const nextClose = lowerText.indexOf(closeTag, cursor);
    if (nextClose === -1) return null;
    const nextOpen = lowerText.indexOf(openPrefix, cursor);
    if (nextOpen !== -1 && nextOpen < nextClose) {
      const openEnd = lowerText.indexOf('}', nextOpen + openPrefix.length);
      if (openEnd !== -1 && openEnd < nextClose) {
        depth += 1;
        cursor = openEnd + 1;
        continue;
      }
    }
    depth -= 1;
    if (depth === 0) {
      return { contentEnd: nextClose, nextPos: nextClose + closeTag.length };
    }
    cursor = nextClose + closeTag.length;
  }
  return null;
}

function tryMatchInlineTokenAt(
  text: string,
  lowerText: string,
  i: number,
  ctx: InlineStyleContext,
): { inner: string; nextPos: number; nextCtx: InlineStyleContext } | null {
  if (text[i] === '{') {
    if (lowerText.startsWith('{color:', i)) {
      const closeBrace = text.indexOf('}', i + 7);
      if (closeBrace !== -1) {
        const color = normalizeHexColor(text.slice(i + 7, closeBrace));
        if (color) {
          const closing = findMatchingClosingTag(lowerText, closeBrace + 1, '{color:', '{/color}');
          if (closing) {
            return {
              inner: text.slice(closeBrace + 1, closing.contentEnd),
              nextPos: closing.nextPos,
              nextCtx: { ...ctx, color },
            };
          }
        }
      }
    }
    if (lowerText.startsWith('{hl:', i)) {
      const closeBrace = text.indexOf('}', i + 4);
      if (closeBrace !== -1) {
        const highlight = normalizeHexColor(text.slice(i + 4, closeBrace));
        if (highlight) {
          const closing = findMatchingClosingTag(lowerText, closeBrace + 1, '{hl:', '{/hl}');
          if (closing) {
            return {
              inner: text.slice(closeBrace + 1, closing.contentEnd),
              nextPos: closing.nextPos,
              nextCtx: { ...ctx, highlight },
            };
          }
        }
      }
    }
    if (lowerText.startsWith('{highlight:', i)) {
      const closeBrace = text.indexOf('}', i + 11);
      if (closeBrace !== -1) {
        const highlight = normalizeHexColor(text.slice(i + 11, closeBrace));
        if (highlight) {
          const closing = findMatchingClosingTag(
            lowerText,
            closeBrace + 1,
            '{highlight:',
            '{/highlight}',
          );
          if (closing) {
            return {
              inner: text.slice(closeBrace + 1, closing.contentEnd),
              nextPos: closing.nextPos,
              nextCtx: { ...ctx, highlight },
            };
          }
        }
      }
    }
    if (lowerText.startsWith('{size:', i)) {
      const closeBrace = text.indexOf('}', i + 6);
      if (closeBrace !== -1) {
        const rawSize = text.slice(i + 6, closeBrace).trim();
        if (/^\d+$/.test(rawSize)) {
          const size = Number(rawSize);
          if (size >= 6 && size <= 96) {
            const closing = findMatchingClosingTag(lowerText, closeBrace + 1, '{size:', '{/size}');
            if (closing) {
              return {
                inner: text.slice(closeBrace + 1, closing.contentEnd),
                nextPos: closing.nextPos,
                nextCtx: { ...ctx, fontSize: size },
              };
            }
          }
        }
      }
    }
    if (lowerText.startsWith('{comment:', i)) {
      const closeBrace = text.indexOf('}', i + 9);
      if (closeBrace !== -1) {
        const memo = text.slice(i + 9, closeBrace).trim();
        if (memo.length > 0) {
          const closing = findMatchingClosingTag(
            lowerText,
            closeBrace + 1,
            '{comment:',
            '{/comment}',
          );
          if (closing) {
            const inner = text.slice(closeBrace + 1, closing.contentEnd);
            if (inner.length > 0) {
              return {
                inner,
                nextPos: closing.nextPos,
                nextCtx: { ...ctx, comment: memo },
              };
            }
          }
        }
      }
    }
    return null;
  }

  if (text[i] === '[') {
    return tryMatchMarkdownLinkAt(text, i, ctx);
  }

  const prevChar = i > 0 ? text[i - 1] : '';
  const precededByAlnum = prevChar.length > 0 && /[A-Za-z0-9]/.test(prevChar);

  // Triple asterisk ***bold+italic*** before **bold**
  if (text.startsWith('***', i) && !precededByAlnum) {
    const closeIdx = text.indexOf('***', i + 3);
    if (closeIdx > i + 3) {
      const inner = text.slice(i + 3, closeIdx);
      if (!/\s/.test(inner[0]) && !/\s/.test(inner[inner.length - 1])) {
        return {
          inner,
          nextPos: closeIdx + 3,
          nextCtx: { ...ctx, bold: true, italic: true },
        };
      }
    }
    return null;
  }

  if (text.startsWith('**', i)) {
    const closeIdx = text.indexOf('**', i + 2);
    if (closeIdx > i + 2) {
      const inner = text.slice(i + 2, closeIdx);
      if (!/\s/.test(inner[0]) && !/\s/.test(inner[inner.length - 1])) {
        return {
          inner,
          nextPos: closeIdx + 2,
          nextCtx: { ...ctx, bold: true },
        };
      }
    }
    return null;
  }

  if (text.startsWith('~~', i)) {
    const closeIdx = text.indexOf('~~', i + 2);
    if (closeIdx > i + 2) {
      const inner = text.slice(i + 2, closeIdx);
      if (!/\s/.test(inner[0]) && !/\s/.test(inner[inner.length - 1])) {
        return {
          inner,
          nextPos: closeIdx + 2,
          nextCtx: { ...ctx, strike: true },
        };
      }
    }
    return null;
  }

  if (text.startsWith('++', i) && !precededByAlnum) {
    const closeIdx = text.indexOf('++', i + 2);
    if (closeIdx > i + 2) {
      const inner = text.slice(i + 2, closeIdx);
      if (!/\s/.test(inner[0]) && !/\s/.test(inner[inner.length - 1])) {
        return {
          inner,
          nextPos: closeIdx + 2,
          nextCtx: { ...ctx, underline: true },
        };
      }
    }
    return null;
  }

  if (text[i] === '*' && text[i + 1] !== '*' && (i === 0 || text[i - 1] !== '*') && !precededByAlnum) {
    if (i + 1 < text.length && !/\s/.test(text[i + 1]) && text[i + 1] !== '*') {
      for (let j = i + 2; j < text.length; j++) {
        if (text[j] === '*') {
          if (text[j + 1] === '*') {
            j += 1;
            continue;
          }
          if (!/\s/.test(text[j - 1]) && text[j - 1] !== '*') {
            return {
              inner: text.slice(i + 1, j),
              nextPos: j + 1,
              nextCtx: { ...ctx, italic: true },
            };
          }
        }
      }
    }
  }

  return null;
}

export function parseInlineSpans(
  text: string,
  inherited: InlineStyleContext = { color: null },
): InlineSpan[] {
  const spans: InlineSpan[] = [];
  const lowerText = text.toLowerCase();
  let plainBuf = '';
  let i = 0;

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      spans.push(makeInlineSpan(plainBuf, inherited));
      plainBuf = '';
    }
  };

  while (i < text.length) {
    const token = tryMatchInlineTokenAt(text, lowerText, i, inherited);
    if (token) {
      flushPlain();
      if (token.inner.length > 0) {
        spans.push(...parseInlineSpans(token.inner, token.nextCtx));
      }
      i = token.nextPos;
      continue;
    }
    plainBuf += text[i];
    i += 1;
  }

  flushPlain();
  return spans;
}

function parseFormattedLine(line: string, enableFormatting: boolean): ParsedLine {
  if (!enableFormatting) {
    return {
      style: 'normal',
      align: null,
      spans: line.length > 0 ? [{ text: line, color: null }] : [],
      plainText: line,
      hasInlineStyles: false,
    };
  }

  let style: ParagraphStyle = 'normal';
  let body = line;
  for (const rule of LINE_STYLE_PATTERNS) {
    const m = line.match(rule.regex);
    if (m) {
      style = rule.style;
      body = m[1];
      break;
    }
  }

  const { text: bodyWithoutAlign, align } = extractAlignTags(body);
  const spans = parseInlineSpans(bodyWithoutAlign);
  const plainText = spans.map((s) => s.text).join('');
  const hasInlineStyles = spans.some(spanHasInlineStyle);

  return {
    style,
    align,
    spans,
    plainText,
    hasInlineStyles,
  };
}

/**
 * Splits a Markdown table row into trimmed raw cell strings.
 * Supports optional outer pipes (`| a | b |`) and escaped pipes (`\|`).
 * Returns null if the line does not contain any unescaped pipe.
 */
function splitMarkdownTableRow(rawLine: string): string[] | null {
  const trimmed = rawLine.trim();
  if (!trimmed.includes('|')) return null;

  const rawCells: string[] = [];
  let buf = '';
  let pipeCount = 0;
  let endedWithUnescapedPipe = false;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      buf += '|';
      i += 1;
      endedWithUnescapedPipe = false;
      continue;
    }
    if (ch === '|') {
      rawCells.push(buf);
      buf = '';
      pipeCount += 1;
      endedWithUnescapedPipe = i === trimmed.length - 1;
      continue;
    }
    buf += ch;
    endedWithUnescapedPipe = false;
  }
  rawCells.push(buf);

  if (pipeCount === 0) return null;

  let start = 0;
  let end = rawCells.length;
  if (trimmed.startsWith('|')) {
    start += 1;
  }
  if (endedWithUnescapedPipe && end > start) {
    end -= 1;
  }

  const cells = rawCells.slice(start, end).map((c) => c.trim());
  return cells.length >= 1 ? cells : null;
}

function isMarkdownDelimiterRow(cells: string[]): boolean {
  return cells.length >= 1 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseDelimiterAlign(cell: string): TextAlign | null {
  if (/^:-{2,}:$/.test(cell)) return 'center';
  if (/^-{2,}:$/.test(cell)) return 'right';
  if (/^:-{2,}$/.test(cell)) return 'left';
  return null;
}

function parseTableCell(rawCell: string): ParsedTableCell {
  const { text: withoutAlign, align } = extractAlignTags(rawCell);
  const { text: withoutBg, bgColor, rowBgColor, colBgColor } = extractCellBgTags(withoutAlign);
  const cleanedCell = withoutBg.trim();
  const spans = parseInlineSpans(cleanedCell);
  const plainText = spans.map((s) => s.text).join('');
  const hasInlineStyles = spans.some(spanHasInlineStyle);
  return {
    spans,
    plainText,
    hasInlineStyles,
    align,
    bgColor,
    rowBgColor,
    colBgColor,
  };
}

function parseListLine(
  rawLine: string,
): { listType: ListType; rawIndent: number; body: string } | null {
  let listType: ListType | null = null;
  let ws = '';
  let body = '';

  const bulletMatch = rawLine.match(BULLET_LIST_REGEX);
  if (bulletMatch) {
    listType = 'bullet';
    ws = bulletMatch[1];
    body = bulletMatch[2];
  } else {
    const orderedMatch = rawLine.match(ORDERED_LIST_REGEX);
    if (orderedMatch) {
      listType = 'ordered';
      ws = orderedMatch[1];
      body = orderedMatch[2];
    }
  }
  if (!listType) return null;

  let expandedSpaces = 0;
  for (let i = 0; i < ws.length; i++) {
    expandedSpaces += ws[i] === '\t' ? 2 : 1;
  }
  const rawIndent = Math.min(5, Math.floor(expandedSpaces / 2));
  return { listType, rawIndent, body };
}

function normalizeTableRowCells(rawCells: string[], colCount: number): ParsedTableCell[] {
  const normalized: string[] = [];
  for (let c = 0; c < colCount; c++) {
    if (c === colCount - 1 && rawCells.length > colCount) {
      normalized.push(rawCells.slice(c).join(' | '));
    } else {
      normalized.push(rawCells[c] ?? '');
    }
  }
  return normalized.map(parseTableCell);
}

/**
 * Parses a manuscript into block-level elements: individual lines and Markdown tables.
 * When `enableFormatting` is false, every line is returned as a plain `line` block.
 */
export function parseFormattedBlocks(
  rawText: string,
  enableFormatting: boolean,
): ParsedBlock[] {
  const normalized = normalizeLineEndings(rawText);
  const rawLines = normalized.split('\n');

  if (!enableFormatting) {
    return rawLines.map((line) => ({
      type: 'line',
      line: parseFormattedLine(line, false),
    }));
  }

  const blocks: ParsedBlock[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    if (i + 1 < rawLines.length) {
      const headerCells = splitMarkdownTableRow(rawLines[i]);
      const delimCells = headerCells ? splitMarkdownTableRow(rawLines[i + 1]) : null;
      if (
        headerCells &&
        delimCells &&
        headerCells.length === delimCells.length &&
        isMarkdownDelimiterRow(delimCells)
      ) {
        const colCount = Math.min(MAX_TABLE_COLS, headerCells.length);
        const colAligns = delimCells.slice(0, colCount).map(parseDelimiterAlign);
        const rows: ParsedTableCell[][] = [normalizeTableRowCells(headerCells, colCount)];
        let j = i + 2;
        while (j < rawLines.length) {
          if (rawLines[j].trim().length === 0) break;
          const rowCells = splitMarkdownTableRow(rawLines[j]);
          if (!rowCells) break;
          rows.push(normalizeTableRowCells(rowCells, colCount));
          j += 1;
        }
        const rowBgColors: (string | null)[] = rows.map((row) => {
          let found: string | null = null;
          for (const cell of row) {
            if (cell.rowBgColor !== null) found = cell.rowBgColor;
          }
          return found;
        });
        const colBgColors: (string | null)[] = [];
        for (let c = 0; c < colCount; c++) {
          let found: string | null = null;
          for (let r = 0; r < rows.length; r++) {
            if (rows[r][c].colBgColor !== null) found = rows[r][c].colBgColor;
          }
          colBgColors.push(found);
        }
        blocks.push({ type: 'table', rows, colCount, colAligns, rowBgColors, colBgColors });
        i = j - 1;
        continue;
      }
    }

    const parsedImage = parseImageLine(rawLines[i]);
    if (parsedImage) {
      blocks.push({
        type: 'image',
        imageId: parsedImage.imageId,
        alt: parsedImage.alt,
        align: parsedImage.align,
      });
      continue;
    }

    const firstListItem = parseListLine(rawLines[i]);
    if (firstListItem) {
      const items: ParsedListItem[] = [];
      let prevIndent = 0;
      const rootListType = firstListItem.listType;
      let j = i;
      while (j < rawLines.length) {
        const parsedItem = parseListLine(rawLines[j]);
        if (!parsedItem) break;
        const isFirst = items.length === 0;
        const indent = isFirst ? 0 : Math.min(5, Math.min(parsedItem.rawIndent, prevIndent + 1));
        if (!isFirst && indent === 0 && parsedItem.listType !== rootListType) {
          break;
        }
        const { text: bodyWithoutAlign, align } = extractAlignTags(parsedItem.body);
        const spans = parseInlineSpans(bodyWithoutAlign);
        const plainText = spans.map((s) => s.text).join('');
        const hasInlineStyles = spans.some(spanHasInlineStyle);
        items.push({
          listType: parsedItem.listType,
          indent,
          spans,
          plainText,
          hasInlineStyles,
          align,
        });
        prevIndent = indent;
        j += 1;
      }
      blocks.push({ type: 'list', items });
      i = j - 1;
      continue;
    }

    blocks.push({
      type: 'line',
      line: parseFormattedLine(rawLines[i], true),
    });
  }

  return blocks;
}

/**
 * Extracts deduplicated image IDs (`img:...`) referenced in the manuscript when formatting is enabled.
 */
export function extractReferencedImageIds(rawText: string, enableFormatting: boolean): string[] {
  if (!enableFormatting) return [];
  const blocks = parseFormattedBlocks(rawText, true);
  const seen = new Set<string>();
  for (const block of blocks) {
    if (block.type === 'image') {
      seen.add(block.imageId);
    }
  }
  return Array.from(seen);
}

/**
 * Returns the plain text that will actually be typed into Google Docs (markup stripped when enabled).
 */
export function extractTypedPlainText(rawText: string, enableFormatting: boolean): string {
  const blocks = parseFormattedBlocks(rawText, enableFormatting);
  return blocks
    .map((block) => {
      if (block.type === 'line') {
        return block.line.plainText;
      }
      if (block.type === 'image') {
        return '';
      }
      if (block.type === 'list') {
        return block.items.map((item) => item.plainText).join('\n');
      }
      return block.rows.map((row) => row.map((cell) => cell.plainText).join('\t')).join('\n');
    })
    .join('\n');
}
