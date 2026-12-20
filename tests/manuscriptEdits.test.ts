import { describe, expect, it } from 'vitest';
import {
  applyAlignTag,
  applyCellBgTag,
  applyCommentWrap,
  applyLinePrefix,
  applyLinkWrap,
  applyListPrefix,
  applyWrapTag,
  insertImageTag,
  insertTableTemplate,
} from '../src/sidepanel/manuscriptEdits';

const TABLE_TEMPLATE = '| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| 内容1 | 内容2 | 内容3 |';

describe('manuscriptEdits', () => {
  describe('applyLinePrefix', () => {
    it('adds a heading prefix to the current line and places the caret at line end', () => {
      const result = applyLinePrefix('本文', 2, 2, '# ');
      expect(result).toEqual({ text: '# 本文', selStart: 4, selEnd: 4 });
    });

    it('toggles the same prefix off', () => {
      const result = applyLinePrefix('# 本文', 4, 4, '# ');
      expect(result).toEqual({ text: '本文', selStart: 2, selEnd: 2 });
    });

    it('switches to a different heading prefix', () => {
      const result = applyLinePrefix('# 本文', 4, 4, '##! ');
      expect(result).toEqual({ text: '##! 本文', selStart: 6, selEnd: 6 });
    });

    it('only edits the line containing the caret', () => {
      const result = applyLinePrefix('一行目\n二行目\n三行目', 5, 5, '## ');
      expect(result.text).toBe('一行目\n## 二行目\n三行目');
      expect(result.selStart).toBe(10);
      expect(result.selEnd).toBe(10);
    });
  });

  describe('applyListPrefix', () => {
    it('adds a bullet prefix', () => {
      const result = applyListPrefix('項目', 2, 2, '- ');
      expect(result).toEqual({ text: '- 項目', selStart: 4, selEnd: 4 });
    });

    it('toggles the same list prefix off', () => {
      const result = applyListPrefix('- 項目', 4, 4, '- ');
      expect(result).toEqual({ text: '項目', selStart: 2, selEnd: 2 });
    });

    it('preserves indentation when toggling', () => {
      const added = applyListPrefix('  項目', 4, 4, '- ');
      expect(added).toEqual({ text: '  - 項目', selStart: 6, selEnd: 6 });
      const removed = applyListPrefix(added.text, added.selStart, added.selEnd, '- ');
      expect(removed).toEqual({ text: '  項目', selStart: 4, selEnd: 4 });
    });

    it('replaces another list prefix', () => {
      const result = applyListPrefix('1. 項目', 6, 6, '- ');
      expect(result).toEqual({ text: '- 項目', selStart: 4, selEnd: 4 });
    });
  });

  describe('applyWrapTag', () => {
    it('inserts default inner text when selection is empty and selects it', () => {
      const result = applyWrapTag('', 0, 0, '**', '**', '太字');
      expect(result).toEqual({ text: '**太字**', selStart: 2, selEnd: 4 });
    });

    it('wraps the selected text and keeps it selected', () => {
      const result = applyWrapTag('重要です', 0, 2, '**', '**', '太字');
      expect(result).toEqual({ text: '**重要**です', selStart: 2, selEnd: 4 });
    });

    it('wraps a selection in the middle with a multi-character open tag', () => {
      const result = applyWrapTag('abcd', 1, 2, '{color:#cc0000}', '{/color}', '色付きテキスト');
      expect(result.text).toBe('a{color:#cc0000}b{/color}cd');
      expect(result.selStart).toBe(1 + '{color:#cc0000}'.length);
      expect(result.selEnd).toBe(result.selStart + 1);
    });
  });

  describe('applyLinkWrap', () => {
    it('inserts default link text and selects the URL when selection is empty', () => {
      const result = applyLinkWrap('abc', 1, 1);
      expect(result.text).toBe('a[リンクテキスト](https://example.com)bc');
      expect(result.selStart).toBe(11);
      expect(result.selEnd).toBe(30);
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('https://example.com');
    });

    it('uses the selected text as the label and selects the URL', () => {
      const result = applyLinkWrap('詳細はこちら', 3, 6);
      expect(result.text).toBe('詳細は[こちら](https://example.com)');
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('https://example.com');
    });
  });

  describe('applyCommentWrap', () => {
    it('inserts default target text and selects the memo when selection is empty', () => {
      const result = applyCommentWrap('', 0, 0);
      expect(result.text).toBe('{comment:コメント内容}対象テキスト{/comment}');
      expect(result.selStart).toBe('{comment:'.length);
      expect(result.selEnd).toBe('{comment:'.length + 'コメント内容'.length);
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('コメント内容');
    });

    it('uses the selected text as the comment target', () => {
      const result = applyCommentWrap('注釈', 0, 2);
      expect(result.text).toBe('{comment:コメント内容}注釈{/comment}');
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('コメント内容');
    });
  });

  describe('applyAlignTag', () => {
    it('inserts an align tag on a plain line and places the caret at line end', () => {
      const result = applyAlignTag('テキスト', 2, 2, 'center');
      expect(result.text).toBe('{align:center}テキスト');
      expect(result.selStart).toBe(result.text.length);
      expect(result.selEnd).toBe(result.text.length);
    });

    it('toggles the same align tag off from a plain line', () => {
      const text = '{align:center}テキスト';
      const result = applyAlignTag(text, text.length, text.length, 'center');
      expect(result).toEqual({ text: 'テキスト', selStart: 4, selEnd: 4 });
    });

    it('inserts the align tag after a heading prefix', () => {
      const result = applyAlignTag('# 見出し', 5, 5, 'right');
      expect(result.text).toBe('# {align:right}見出し');
      expect(result.selStart).toBe(result.text.length);
      expect(result.selEnd).toBe(result.text.length);
    });

    it('inserts the align tag inside the current table cell only', () => {
      const result = applyAlignTag('| A | B |', 6, 6, 'right');
      const updatedCell = ' {align:right}B ';
      expect(result.text).toBe('| A | {align:right}B |');
      expect(result.selStart).toBe(5 + updatedCell.length);
      expect(result.selEnd).toBe(5 + updatedCell.length);
    });

    it('toggles the align tag off inside a table cell', () => {
      const text = '| A | {align:right}B |';
      const cursor = text.indexOf('B');
      const result = applyAlignTag(text, cursor, cursor, 'right');
      expect(result).toEqual({ text: '| A | B |', selStart: 8, selEnd: 8 });
    });
  });

  describe('applyCellBgTag', () => {
    it('inserts a bg tag at the caret and moves the caret after it', () => {
      const result = applyCellBgTag('| A |', 2, 2, '#efefef');
      expect(result.text).toBe('| {bg:#efefef}A |');
      expect(result.selStart).toBe(2 + '{bg:#efefef}'.length);
      expect(result.selEnd).toBe(result.selStart);
    });

    it('inserts at the end of text', () => {
      const result = applyCellBgTag('abc', 3, 3, '#ffffff');
      expect(result.text).toBe('abc{bg:#ffffff}');
      expect(result.selStart).toBe(3 + '{bg:#ffffff}'.length);
    });
  });

  describe('insertTableTemplate', () => {
    it('inserts the template with no surrounding newlines into empty text and selects first cell', () => {
      const result = insertTableTemplate('', 0, 0);
      expect(result.text).toBe(TABLE_TEMPLATE);
      expect(result.selStart).toBe(2);
      expect(result.selEnd).toBe(4);
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('列1');
    });

    it('adds leading and trailing newlines when surrounded by text', () => {
      const result = insertTableTemplate('前後', 1, 1);
      expect(result.text).toBe(`前\n${TABLE_TEMPLATE}\n後`);
      expect(result.selStart).toBe(4);
      expect(result.selEnd).toBe(6);
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('列1');
    });

    it('does not add a leading newline when the preceding text already ends with one', () => {
      const result = insertTableTemplate('前\n', 2, 2);
      expect(result.text).toBe(`前\n${TABLE_TEMPLATE}`);
      expect(result.selStart).toBe(4);
      expect(result.selEnd).toBe(6);
      expect(result.text.slice(result.selStart, result.selEnd)).toBe('列1');
    });
  });

  describe('insertImageTag', () => {
    it('inserts an image tag at the caret and moves the caret after it', () => {
      const result = insertImageTag('', 0, 0, { id: 'img:1', name: '図' });
      expect(result.text).toBe('![図](img:1)');
      expect(result.selStart).toBe(result.text.length);
      expect(result.selEnd).toBe(result.text.length);
    });

    it('adds leading and trailing newlines when surrounded by text and strips brackets from alt', () => {
      const result = insertImageTag('前後', 1, 1, { id: 'img:1', name: '[写真]' });
      const inserted = '\n![写真](img:1)\n';
      expect(result.text).toBe(`前${inserted}後`);
      expect(result.selStart).toBe(1 + inserted.length);
      expect(result.selEnd).toBe(1 + inserted.length);
    });

    it('falls back to the image id when the sanitized name is empty', () => {
      const result = insertImageTag('', 0, 0, { id: 'img:2', name: '[]' });
      expect(result.text).toBe('![img:2](img:2)');
    });
  });
});
