import { parseTextAlignToken } from '../planner/formatting';
import type { TextAlign } from '../planner/schema';

export interface ManuscriptEditResult {
  text: string;
  selStart: number;
  selEnd: number;
}

export function applyLinePrefix(
  text: string,
  selStart: number,
  _selEnd: number,
  prefix: string,
): ManuscriptEditResult {
  const start = selStart;
  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = text.indexOf('\n', start);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const currentLine = text.slice(lineStart, lineEnd);

  const existingMatch = currentLine.match(/^(##?!\s+|#{1,4}\s+)/);
  const stripped = existingMatch ? currentLine.slice(existingMatch[0].length) : currentLine;
  const nextLine =
    existingMatch && existingMatch[0] === prefix ? stripped : `${prefix}${stripped}`;

  const nextText = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
  const caret = lineStart + nextLine.length;
  return { text: nextText, selStart: caret, selEnd: caret };
}

export function applyListPrefix(
  text: string,
  selStart: number,
  _selEnd: number,
  prefix: '- ' | '1. ',
): ManuscriptEditResult {
  const start = selStart;
  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = text.indexOf('\n', start);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const currentLine = text.slice(lineStart, lineEnd);

  const indentMatch = currentLine.match(/^([ \t]*)/);
  const indent = indentMatch ? indentMatch[1] : '';
  const withoutIndent = currentLine.slice(indent.length);
  const existingList = withoutIndent.match(/^([-*]\s+|\d+\.\s+)/);
  const stripped = existingList ? withoutIndent.slice(existingList[0].length) : withoutIndent;
  const nextLine =
    existingList && existingList[0] === prefix
      ? `${indent}${stripped}`
      : `${indent}${prefix}${stripped}`;

  const nextText = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
  const caret = lineStart + nextLine.length;
  return { text: nextText, selStart: caret, selEnd: caret };
}

export function applyWrapTag(
  text: string,
  selStart: number,
  selEnd: number,
  openTag: string,
  closeTag: string,
  defaultInner: string,
): ManuscriptEditResult {
  const start = selStart;
  const end = selEnd;
  const selected = text.slice(start, end);
  const inner = selected.length > 0 ? selected : defaultInner;
  const inserted = `${openTag}${inner}${closeTag}`;
  const nextText = text.slice(0, start) + inserted + text.slice(end);
  const innerStart = start + openTag.length;
  return { text: nextText, selStart: innerStart, selEnd: innerStart + inner.length };
}

export function applyLinkWrap(
  text: string,
  selStart: number,
  selEnd: number,
): ManuscriptEditResult {
  const start = selStart;
  const end = selEnd;
  const selected = text.slice(start, end);
  const label = selected.length > 0 ? selected : 'リンクテキスト';
  const defaultUrl = 'https://example.com';
  const inserted = `[${label}](${defaultUrl})`;
  const nextText = text.slice(0, start) + inserted + text.slice(end);
  const urlStart = start + 1 + label.length + 2;
  return { text: nextText, selStart: urlStart, selEnd: urlStart + defaultUrl.length };
}

export function applyCommentWrap(
  text: string,
  selStart: number,
  selEnd: number,
): ManuscriptEditResult {
  const start = selStart;
  const end = selEnd;
  const selected = text.slice(start, end);
  const target = selected.length > 0 ? selected : '対象テキスト';
  const defaultMemo = 'コメント内容';
  const prefix = '{comment:';
  const inserted = `${prefix}${defaultMemo}}${target}{/comment}`;
  const nextText = text.slice(0, start) + inserted + text.slice(end);
  const memoStart = start + prefix.length;
  return { text: nextText, selStart: memoStart, selEnd: memoStart + defaultMemo.length };
}

export function applyAlignTag(
  text: string,
  selStart: number,
  _selEnd: number,
  align: TextAlign,
): ManuscriptEditResult {
  const start = selStart;
  const lineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const lineEndIdx = text.indexOf('\n', start);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const currentLine = text.slice(lineStart, lineEnd);

  const toggleAlignInFragment = (fragment: string, insertAtStart: boolean): string => {
    let existingAlign: TextAlign | null = null;
    const stripped = fragment.replace(/\{align:([^}]+)\}/gi, (full, tok: string) => {
      const parsed = parseTextAlignToken(tok);
      if (!parsed) return full;
      existingAlign = parsed;
      return '';
    });
    if (existingAlign === align) {
      return stripped;
    }
    const tag = `{align:${align}}`;
    if (insertAtStart) {
      const leadingWs = stripped.match(/^\s*/)?.[0] ?? '';
      return `${leadingWs}${tag}${stripped.slice(leadingWs.length)}`;
    }
    return `${tag}${stripped}`;
  };

  let nextLine: string;
  let caretOffsetInLine: number;

  const hasUnescapedPipe = /(?:^|[^\\])\|/.test(currentLine);
  const isDelimiter = /^[\s|:-]+$/.test(currentLine);
  if (hasUnescapedPipe && !isDelimiter) {
    const col = Math.max(0, Math.min(currentLine.length, start - lineStart));
    let cellStart = 0;
    for (let i = col - 1; i >= 0; i--) {
      if (currentLine[i] === '|' && (i === 0 || currentLine[i - 1] !== '\\')) {
        cellStart = i + 1;
        break;
      }
    }
    let cellEnd = currentLine.length;
    for (let i = col; i < currentLine.length; i++) {
      if (currentLine[i] === '|' && (i === 0 || currentLine[i - 1] !== '\\')) {
        cellEnd = i;
        break;
      }
    }
    const updatedCell = toggleAlignInFragment(currentLine.slice(cellStart, cellEnd), true);
    nextLine = currentLine.slice(0, cellStart) + updatedCell + currentLine.slice(cellEnd);
    caretOffsetInLine = cellStart + updatedCell.length;
  } else {
    const headingMatch = currentLine.match(/^(##?!\s+|#{1,4}\s+)/);
    const prefix = headingMatch ? headingMatch[0] : '';
    const rest = currentLine.slice(prefix.length);
    nextLine = prefix + toggleAlignInFragment(rest, false);
    caretOffsetInLine = nextLine.length;
  }

  const nextText = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
  const caret = lineStart + caretOffsetInLine;
  return { text: nextText, selStart: caret, selEnd: caret };
}

export function applyCellBgTag(
  text: string,
  selStart: number,
  _selEnd: number,
  colorHex: string,
): ManuscriptEditResult {
  const start = selStart;
  const tag = `{bg:${colorHex}}`;
  const nextText = text.slice(0, start) + tag + text.slice(start);
  const caret = start + tag.length;
  return { text: nextText, selStart: caret, selEnd: caret };
}

export function insertTableTemplate(
  text: string,
  selStart: number,
  selEnd: number,
): ManuscriptEditResult {
  const start = selStart;
  const end = selEnd;
  const before = text.slice(0, start);
  const after = text.slice(end);
  const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
  const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
  const template = '| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| 内容1 | 内容2 | 内容3 |';
  const inserted = `${needsLeadingNewline ? '\n' : ''}${template}${needsTrailingNewline ? '\n' : ''}`;
  const nextText = before + inserted + after;
  const selectStart = start + (needsLeadingNewline ? 1 : 0) + 2;
  return { text: nextText, selStart: selectStart, selEnd: selectStart + 2 };
}

export function insertImageTag(
  text: string,
  selStart: number,
  selEnd: number,
  asset: { id: string; name: string },
): ManuscriptEditResult {
  const start = selStart;
  const end = selEnd;
  const before = text.slice(0, start);
  const after = text.slice(end);
  const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
  const needsTrailingNewline = after.length > 0 && !after.startsWith('\n');
  const safeAlt = asset.name.replace(/[\[\]]/g, '').trim() || asset.id;
  const tag = `![${safeAlt}](${asset.id})`;
  const inserted = `${needsLeadingNewline ? '\n' : ''}${tag}${needsTrailingNewline ? '\n' : ''}`;
  const nextText = before + inserted + after;
  const caret = start + inserted.length;
  return { text: nextText, selStart: caret, selEnd: caret };
}
