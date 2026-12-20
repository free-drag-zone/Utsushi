/**
 * Normalizes line endings to LF while preserving original characters in expected text.
 */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

/**
 * Normalizes a string for morphological / reading lookup only (never alters committed output).
 */
export function normalizeForReading(text: string): string {
  return text.normalize('NFC');
}

/**
 * Converts Katakana (ァ-ヶ, ヴ) to Hiragana (ぁ-ゖ, ゔ).
 */
export function katakanaToHiragana(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // ァ (0x30A1) .. ヶ (0x30F6) -> ぁ (0x3041) .. ゖ (0x3096)
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += text[i];
    }
  }
  return out;
}

/**
 * Converts ASCII visible characters (0x21..0x7E) to fullwidth equivalents for optional IME display.
 */
export function toFullwidthAscii(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x21 && code <= 0x7e) {
      out += String.fromCharCode(code + 0xfee0);
    } else {
      out += text[i];
    }
  }
  return out;
}

const graphemeSegmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });

export function splitGraphemes(text: string): string[] {
  const result: string[] = [];
  for (const { segment } of graphemeSegmenter.segment(text)) {
    result.push(segment);
  }
  return result;
}

export interface ManuscriptWarning {
  code: 'auto_list' | 'markdown_heading' | 'auto_replace' | 'url' | 'special_chars';
  message: string;
  line: number;
  sample: string;
}

const MARKDOWN_LINK_URL_REGEX = /^(?:https?:\/\/|mailto:)\S+$/i;

function stripMarkdownLinkUrls(line: string): string {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '[' && (i === 0 || line[i - 1] !== '!')) {
      let bracketDepth = 1;
      let closeBracket = -1;
      for (let j = i + 1; j < line.length; j++) {
        if (line[j] === '[') bracketDepth += 1;
        else if (line[j] === ']') {
          bracketDepth -= 1;
          if (bracketDepth === 0) {
            closeBracket = j;
            break;
          }
        }
      }
      if (closeBracket > i + 1 && line[closeBracket + 1] === '(') {
        let parenDepth = 1;
        let closeParen = -1;
        for (let k = closeBracket + 2; k < line.length; k++) {
          if (line[k] === '(') parenDepth += 1;
          else if (line[k] === ')') {
            parenDepth -= 1;
            if (parenDepth === 0) {
              closeParen = k;
              break;
            }
          }
        }
        if (closeParen !== -1) {
          const url = line.slice(closeBracket + 2, closeParen).trim();
          if (MARKDOWN_LINK_URL_REGEX.test(url)) {
            out += line.slice(i + 1, closeBracket);
            i = closeParen + 1;
            continue;
          }
        }
      }
    }
    out += line[i];
    i += 1;
  }
  return out;
}

/**
 * Detects patterns that Google Docs may auto-format if automatic substitutions / Markdown detection are left ON.
 */
export function detectManuscriptWarnings(
  rawText: string,
  options?: { enableFormatting?: boolean },
): ManuscriptWarning[] {
  const text = normalizeLineEndings(rawText);
  const lines = text.split('\n');
  const warnings: ManuscriptWarning[] = [];
  const formattingEnabled = options?.enableFormatting ?? false;

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;
    const headingMatch = formattingEnabled ? line.match(/^(?:#{1,4}|##?!)\s+(.*)$/) : null;
    const isAutoListLine = formattingEnabled
      ? /^\s*(\d+\)|[•・])\s+/.test(line) ||
        (headingMatch !== null && /^\s*(?:\d+[.)]|[-*•・])\s+/.test(headingMatch[1]))
      : /^\s*(\d+[.)]|[-*•・])\s+/.test(line);
    if (isAutoListLine) {
      warnings.push({
        code: 'auto_list',
        message: '行頭の記号で自動リスト化が発動する可能性があります（「リストを自動検出」をオフ推奨）',
        line: lineNo,
        sample: line.slice(0, 24),
      });
    }
    const isManagedHeading = formattingEnabled && /^(#{1,4}|##?!)\s+/.test(line);
    const hasUnmanagedHeading = !isManagedHeading && /^#{1,6}\s+/.test(line);
    const hasUnmanagedBold = !formattingEnabled && /\*\*[^*]+\*\*/.test(line);
    if (hasUnmanagedHeading || hasUnmanagedBold) {
      warnings.push({
        code: 'markdown_heading',
        message: 'Markdown 自動検出が有効だと見出し・太字に変換される可能性があります',
        line: lineNo,
        sample: line.slice(0, 24),
      });
    }
    const isTableDelimiter =
      formattingEnabled &&
      /^\s*(?:\|(?:\s*:?-{2,}:?\s*\|?)+|(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?)\s*$/.test(line);
    if (!isTableDelimiter && /(--|->|<-|<->|\(c\)|\(r\)|\(tm\)|"[^"]+"|'[^']+')/i.test(line)) {
      warnings.push({
        code: 'auto_replace',
        message: '自動置換・スマート引用符で記号が書き換わる可能性があります',
        line: lineNo,
        sample: line.slice(0, 32),
      });
    }
    const urlCheckLine = formattingEnabled ? stripMarkdownLinkUrls(line) : line;
    if (/https?:\/\/\S+/.test(urlCheckLine)) {
      warnings.push({
        code: 'url',
        message: 'URL が自動でリンク化される可能性があります（「リンクを自動検出」をオフ推奨）',
        line: lineNo,
        sample: urlCheckLine.match(/https?:\/\/\S+/)?.[0].slice(0, 32) ?? '',
      });
    }
    if (/[\u00a0\u200b-\u200d\ufeff]/.test(line)) {
      warnings.push({
        code: 'special_chars',
        message: 'NBSP またはゼロ幅文字が含まれています',
        line: lineNo,
        sample: line.slice(0, 24),
      });
    }
  });

  return warnings;
}
