import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CdpTransport } from '../src/player/cdpTransport';
import {
  DEFAULT_CDP_PROFILE,
  type CdpProfile,
  type FormatAction,
  type ParagraphStyle,
  type TextAlign,
} from '../src/planner/schema';

interface RecordedCall {
  method: string;
  params: Record<string, unknown>;
}

let calls: RecordedCall[] = [];

function profile(overrides: Partial<CdpProfile> = {}): CdpProfile {
  return { ...DEFAULT_CDP_PROFILE, ...overrides };
}

/**
 * Deterministic fake results for every Runtime.evaluate script in CdpTransport.
 * Matching is done on recognisable substrings of the script text; unknown scripts
 * throw so a newly added evaluate call cannot silently go unmatched.
 */
function evaluateExpression(expression: string): unknown {
  const e = expression;

  // Platform check (isMacPlatform)
  if (e.includes('navigator.platform')) return false;

  // prepareFocus iframe script
  if (e.includes('iframe_focused')) return 'iframe_focused';

  // applyParagraphStyle dropdown item lookup
  if (e.includes('matchesStyle')) return { x: 110, y: 60 };

  // clickColorPaletteSwatch swatch lookup
  if (e.includes('parseRgb')) return { x: 120, y: 70, dist: 0 };

  // toggleStrikethroughViaMenu: "Text" submenu item
  if (e.includes("cleaned === 'テキスト'")) return { x: 130, y: 80 };

  // toggleStrikethroughViaMenu: "Strikethrough" menu item
  if (e.includes('取り消し線|打ち消し線|Strikethrough')) return { x: 140, y: 90 };

  // isToolbarFormatPressed (cursor inline format idempotency check): proceed
  if (e.includes("if (pressed === 'true') return true;")) return null;

  // clickHighlightNoneButton
  if (e.includes('popupButtons')) return { x: 150, y: 60 };

  // applyFontSize focus/select input
  if (e.includes('inp.select()')) return { ok: true };

  // findListToggleButton
  if (e.includes('isBullet')) return { x: 160, y: 55, pressed: false };

  // applyInsertLink focus/select input
  if (e.includes('if (!(el instanceof HTMLInputElement)) continue;')) return { ok: true };

  // applyAddComment: tagging pre-existing inputs (no return value expected)
  if (e.includes("el.setAttribute('data-utsushi-preexisting', '1');")) return undefined;

  // applyAddComment: box polling
  if (e.includes('selectAndMeasure')) {
    return { x: 190, y: 85, inViewport: true, alreadyFocused: true };
  }

  // applyAddComment: focus check
  if (e.includes("if (typeof el.focus === 'function') el.focus();")) return { ok: true };

  // applyAddComment: draft closed polling
  if (e.includes('if (!el || !el.isConnected) return true;')) return true;

  // applyAddComment: submit button lookup
  if (e.includes('isEnabledSubmit')) return { x: 200, y: 95, inViewport: true };

  // applyAddComment: retry click fallback (not expected to be reached)
  if (e.includes("typeof btn.click === 'function'")) return true;

  // applyAddComment: DOM marker cleanup (no return value expected)
  if (e.includes("el.removeAttribute('data-utsushi-preexisting');")) return undefined;

  // applyInsertLink: input lookup (not the focus script)
  if (e.includes('r.width <= 40') && !e.includes('instanceof HTMLInputElement')) {
    return { x: 170, y: 65 };
  }

  // applyInsertLink: apply button lookup
  if (e.includes('^(適用|Apply)$')) return { x: 180, y: 75 };

  // insertTable: insert menu button lookup
  if (e.includes("document.querySelector('#docs-insert-menu')")) return { x: 210, y: 30 };

  // insertTable: "Table" menu item lookup
  if (e.includes('sampleLabels')) return { pos: { x: 220, y: 40 }, sampleLabels: [] };

  // readDimensionPickerInfo: report the target 3x2 size so the picker converges
  if (e.includes('goog-dimension-picker-mousecatcher')) {
    return {
      left: 300,
      top: 200,
      pitchX: 18,
      pitchY: 18,
      curCols: 3,
      curRows: 2,
    };
  }

  // insertImage clipboard write
  if (e.includes('new ClipboardItem')) return { ok: true };

  // checkDocsPageStatus
  if (e.includes('docs-toolbar-mode-switcher')) {
    return {
      docId: 'doc123',
      hasTextEventTarget: true,
      isReadOnlyHint: false,
      isSuggestingHint: false,
    };
  }

  // closeOverflowToolbarIfOpen: treat overflow toolbar as already closed
  if (e.includes('#moreButton') && e.includes("btn.getAttribute('aria-pressed')")) {
    return null;
  }

  // findVisibleToolbarButtonPos (generic visible toolbar button lookup)
  if (
    e.includes('const selectors = [') &&
    e.includes("el.getAttribute('aria-hidden') === 'true'")
  ) {
    return { x: 100, y: 50 };
  }

  throw new Error(`Unhandled Runtime.evaluate expression: ${e.slice(0, 160)}`);
}

const sendCommandMock = vi.fn(
  async (
    _target: { tabId: number },
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<unknown> => {
    calls.push({ method, params });
    if (method === 'Runtime.evaluate') {
      const expression = String(params.expression ?? '');
      return { result: { value: evaluateExpression(expression) } };
    }
    return {};
  },
);

beforeAll(() => {
  (globalThis as unknown as { chrome: unknown }).chrome = {
    debugger: { sendCommand: sendCommandMock },
  };
});

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  sendCommandMock.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

function normalizeCalls(recorded: RecordedCall[]): RecordedCall[] {
  return recorded.map((call) => {
    if (
      call.method === 'Runtime.evaluate' &&
      typeof call.params.expression === 'string'
    ) {
      const { expression, ...rest } = call.params;
      return {
        method: call.method,
        params: {
          ...rest,
          expression: (expression as string).replace(/\s+/g, ' ').trim(),
        },
      };
    }
    return { method: call.method, params: { ...call.params } };
  });
}

async function runScenario(
  name: string,
  action: (transport: CdpTransport) => Promise<unknown>,
): Promise<void> {
  const transport = new CdpTransport(7);
  const pending = action(transport);
  await vi.runAllTimersAsync();
  await pending;
  expect(normalizeCalls(calls)).toMatchSnapshot(name);
}

describe('CdpTransport characterization', () => {
  describe('compose', () => {
    it('without sendKey229', async () => {
      await runScenario('compose sendKey229=false', (t) =>
        t.compose('こんにちは', profile({ sendKey229: false })),
      );
    });

    it('with sendKey229', async () => {
      await runScenario('compose sendKey229=true', (t) =>
        t.compose('こんにちは', profile({ sendKey229: true })),
      );
    });
  });

  describe('commit', () => {
    it('clearBeforeCommit with active composition', async () => {
      await runScenario('commit clearBeforeCommit=true active=true', (t) =>
        t.commit('hello', profile({ clearBeforeCommit: true }), true),
      );
    });

    it('clearBeforeCommit without active composition', async () => {
      await runScenario('commit clearBeforeCommit=true active=false', (t) =>
        t.commit('hello', profile({ clearBeforeCommit: true }), false),
      );
    });

    it('without clearBeforeCommit', async () => {
      await runScenario('commit clearBeforeCommit=false', (t) =>
        t.commit('hello', profile({ clearBeforeCommit: false }), true),
      );
    });
  });

  describe('cancelComposition', () => {
    it('escapeKey mode', async () => {
      await runScenario('cancelComposition escapeKey', (t) =>
        t.cancelComposition(profile({ cancelMode: 'escapeKey' })),
      );
    });

    it('emptyComposition mode', async () => {
      await runScenario('cancelComposition emptyComposition', (t) =>
        t.cancelComposition(profile({ cancelMode: 'emptyComposition' })),
      );
    });
  });

  describe('sendKey', () => {
    it('Enter rawKeyDown_char_keyUp', async () => {
      await runScenario('sendKey Enter rawKeyDown_char_keyUp', (t) =>
        t.sendKey('Enter', profile({ enterMode: 'rawKeyDown_char_keyUp' })),
      );
    });

    it('Enter keyDown_text_keyUp', async () => {
      await runScenario('sendKey Enter keyDown_text_keyUp', (t) =>
        t.sendKey('Enter', profile({ enterMode: 'keyDown_text_keyUp' })),
      );
    });

    it('Enter insertText', async () => {
      await runScenario('sendKey Enter insertText', (t) =>
        t.sendKey('Enter', profile({ enterMode: 'insertText' })),
      );
    });

    it('Tab', async () => {
      await runScenario('sendKey Tab', (t) => t.sendKey('Tab', profile()));
    });

    it('Backspace', async () => {
      await runScenario('sendKey Backspace', (t) => t.sendKey('Backspace', profile()));
    });

    it('arbitrary key falls back to insertText', async () => {
      await runScenario('sendKey other', (t) => t.sendKey('x', profile()));
    });
  });

  describe('sendChar', () => {
    for (const ch of ['a', 'A', '1', '!']) {
      it(`dispatchKeyEvent ${JSON.stringify(ch)}`, async () => {
        await runScenario(`sendChar dispatchKeyEvent ${ch}`, (t) =>
          t.sendChar(ch, profile({ charMode: 'dispatchKeyEvent' })),
        );
      });
    }

    it('insertText mode', async () => {
      await runScenario('sendChar insertText', (t) =>
        t.sendChar('a', profile({ charMode: 'insertText' })),
      );
    });
  });

  describe('sendUndo', () => {
    it('non-mac Ctrl+Z', async () => {
      await runScenario('sendUndo', (t) => t.sendUndo());
    });
  });

  describe('prepareFocus', () => {
    for (const focusMode of ['none', 'emulation', 'iframeFocus', 'both'] as const) {
      it(focusMode, async () => {
        await runScenario(`prepareFocus ${focusMode}`, (t) =>
          t.prepareFocus(profile({ focusMode })),
        );
      });
    }
  });

  describe('applyFormat', () => {
    describe('paragraphStyle', () => {
      for (const style of [
        'normal',
        'title',
        'subtitle',
        'heading1',
        'heading2',
        'heading3',
        'heading4',
      ] as ParagraphStyle[]) {
        it(style, async () => {
          const action: FormatAction = { kind: 'paragraphStyle', style };
          await runScenario(`paragraphStyle ${style}`, (t) =>
            t.applyFormat(action, profile()),
          );
        });
      }
    });

    describe('textColor', () => {
      for (const scope of ['backwardChars', 'paragraph', 'cursor'] as const) {
        it(scope, async () => {
          const action: FormatAction = {
            kind: 'textColor',
            color: '#ff0000',
            scope,
            charCount: 3,
          };
          await runScenario(`textColor ${scope}`, (t) => t.applyFormat(action, profile()));
        });
      }
    });

    it('insertTable', async () => {
      await runScenario('insertTable', (t) =>
        t.applyFormat({ kind: 'insertTable', rows: 2, cols: 3 }, profile()),
      );
    });

    it('tableNextCell', async () => {
      await runScenario('tableNextCell', (t) =>
        t.applyFormat({ kind: 'tableNextCell', isRowBreak: true }, profile()),
      );
    });

    it('exitTable', async () => {
      await runScenario('exitTable', (t) =>
        t.applyFormat({ kind: 'exitTable', followedByBlock: true }, profile()),
      );
    });

    it('bold', async () => {
      await runScenario('bold', (t) =>
        t.applyFormat({ kind: 'bold', scope: 'backwardChars', charCount: 2 }, profile()),
      );
    });

    describe('textAlign', () => {
      for (const align of ['left', 'center', 'right', 'justify'] as TextAlign[]) {
        it(align, async () => {
          await runScenario(`textAlign ${align}`, (t) =>
            t.applyFormat({ kind: 'textAlign', align }, profile()),
          );
        });
      }
    });

    it('cellBgColor', async () => {
      await runScenario('cellBgColor', (t) =>
        t.applyFormat({ kind: 'cellBgColor', color: '#00ff00' }, profile()),
      );
    });

    it('insertImage', async () => {
      const transport = new CdpTransport(7);
      transport.setImages([
        { id: 'img1', dataUrl: 'data:image/png;base64,AAAA' },
      ]);
      const pending = transport.applyFormat(
        { kind: 'insertImage', imageId: 'img1', alt: 'sample' },
        profile(),
      );
      await vi.runAllTimersAsync();
      await pending;
      expect(normalizeCalls(calls)).toMatchSnapshot('insertImage');
    });

    describe('inlineFormat', () => {
      it('bold backwardChars', async () => {
        await runScenario('inlineFormat bold backwardChars', (t) =>
          t.applyFormat(
            { kind: 'inlineFormat', style: 'bold', scope: 'backwardChars', charCount: 2 },
            profile(),
          ),
        );
      });

      it('italic cursor', async () => {
        await runScenario('inlineFormat italic cursor', (t) =>
          t.applyFormat(
            { kind: 'inlineFormat', style: 'italic', scope: 'cursor' },
            profile(),
          ),
        );
      });

      it('underline backwardChars', async () => {
        await runScenario('inlineFormat underline backwardChars', (t) =>
          t.applyFormat(
            {
              kind: 'inlineFormat',
              style: 'underline',
              scope: 'backwardChars',
              charCount: 1,
            },
            profile(),
          ),
        );
      });

      it('strike backwardChars', async () => {
        await runScenario('inlineFormat strike backwardChars', (t) =>
          t.applyFormat(
            { kind: 'inlineFormat', style: 'strike', scope: 'backwardChars', charCount: 2 },
            profile(),
          ),
        );
      });

      it('strike cursor', async () => {
        await runScenario('inlineFormat strike cursor', (t) =>
          t.applyFormat(
            { kind: 'inlineFormat', style: 'strike', scope: 'cursor' },
            profile(),
          ),
        );
      });
    });

    describe('highlightColor', () => {
      it('color backwardChars', async () => {
        await runScenario('highlightColor color backwardChars', (t) =>
          t.applyFormat(
            {
              kind: 'highlightColor',
              color: '#ffff00',
              scope: 'backwardChars',
              charCount: 2,
            },
            profile(),
          ),
        );
      });

      it('null color cursor', async () => {
        await runScenario('highlightColor null cursor', (t) =>
          t.applyFormat(
            { kind: 'highlightColor', color: null, scope: 'cursor' },
            profile(),
          ),
        );
      });
    });

    describe('fontSize', () => {
      it('backwardChars', async () => {
        await runScenario('fontSize backwardChars', (t) =>
          t.applyFormat(
            {
              kind: 'fontSize',
              size: 14,
              scope: 'backwardChars',
              charCount: 2,
            },
            profile(),
          ),
        );
      });

      it('cursor', async () => {
        await runScenario('fontSize cursor', (t) =>
          t.applyFormat({ kind: 'fontSize', size: 14, scope: 'cursor' }, profile()),
        );
      });
    });

    describe('listStart', () => {
      it('bullet', async () => {
        await runScenario('listStart bullet', (t) =>
          t.applyFormat({ kind: 'listStart', listType: 'bullet' }, profile()),
        );
      });

      it('ordered', async () => {
        await runScenario('listStart ordered', (t) =>
          t.applyFormat({ kind: 'listStart', listType: 'ordered' }, profile()),
        );
      });
    });

    describe('listIndent', () => {
      it('positive delta', async () => {
        await runScenario('listIndent +2', (t) =>
          t.applyFormat({ kind: 'listIndent', delta: 2 }, profile()),
        );
      });

      it('negative delta', async () => {
        await runScenario('listIndent -2', (t) =>
          t.applyFormat({ kind: 'listIndent', delta: -2 }, profile()),
        );
      });
    });

    it('listExit', async () => {
      await runScenario('listExit', (t) =>
        t.applyFormat(
          { kind: 'listExit', lastIndent: 1, followedByBlock: true },
          profile(),
        ),
      );
    });

    it('insertLink', async () => {
      await runScenario('insertLink', (t) =>
        t.applyFormat(
          { kind: 'insertLink', url: 'https://example.com', charCount: 4 },
          profile(),
        ),
      );
    });

    it('addComment', async () => {
      await runScenario('addComment', (t) =>
        t.applyFormat(
          { kind: 'addComment', comment: 'hello', charCount: 3 },
          profile(),
        ),
      );
    });
  });

  describe('checkDocsPageStatus', () => {
    it('returns evaluated status', async () => {
      await runScenario('checkDocsPageStatus', (t) => t.checkDocsPageStatus());
    });
  });
});
