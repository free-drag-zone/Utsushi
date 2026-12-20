import type {
  CdpProfile,
  FormatAction,
  InlineStyleKind,
  ListType,
  ParagraphStyle,
  TextAlign,
} from '../planner/schema';
import type { CdpLogEntry, DocsPageStatus, Transport } from './transport';
import {
  ADD_COMMENT_BUTTON_SELECTORS,
  CELL_BG_COLOR_BUTTON_SELECTORS,
  FONT_SIZE_INPUT_SELECTORS,
  FORMAT_MENU_BUTTON_SELECTORS,
  HIGHLIGHT_COLOR_BUTTON_SELECTORS,
  INSERT_LINK_BUTTON_SELECTORS,
  MORE_BUTTON_SELECTORS,
  PARAGRAPH_STYLE_BUTTON_SELECTORS,
  TEXT_COLOR_BUTTON_SELECTORS,
  TOOLBAR_FORMAT_BUTTON_SELECTORS,
} from './cdp/docsSelectors';
import {
  colorPaletteSwatchScript,
  commentBoxScript,
  commentCleanupMarkersScript,
  commentDraftClosedScript,
  commentInputFocusScript,
  commentRetryClickScript,
  commentSubmitButtonScript,
  commentTagPreexistingScript,
  copyImageToClipboardScript,
  dimensionPickerInfoScript,
  docsPageStatusScript,
  findVisibleToolbarButtonScript,
  focusDocsIframeScript,
  fontSizeInputFocusScript,
  formatMenuTextItemScript,
  highlightNoneButtonScript,
  insertLinkApplyButtonScript,
  insertLinkInputFocusScript,
  insertLinkInputLookupScript,
  insertMenuButtonScript,
  insertTableMenuItemScript,
  isMacPlatformScript,
  listToggleButtonScript,
  overflowToolbarButtonScript,
  paragraphStyleMenuItemScript,
  strikethroughMenuItemScript,
  toolbarFormatPressedScript,
} from './cdp/domScripts';
import {
  describeAsciiChar,
  digitKeySpec,
  KEY_SPECS,
  MODIFIER_ALT,
  MODIFIER_CTRL,
  MODIFIER_META,
  MODIFIER_SHIFT,
  TEXT_ALIGN_KEY_SPECS,
  type KeySpec,
} from './cdp/keys';

const MAX_LOG_ENTRIES = 2000;

/**
 * Chrome DevTools Protocol transport operating over `chrome.debugger.sendCommand`.
 * Designed to live inside the MV3 Service Worker, which is the sole owner of the debugger session.
 */
export class CdpTransport implements Transport {
  private readonly tabId: number;
  private readonly logs: CdpLogEntry[] = [];
  private isMacCache: boolean | null = null;
  private activeSyntheticMouseOps = 0;
  private syntheticMouseSuppressUntil = 0;
  private readonly imageMap = new Map<string, string>();
  private lastStartedListType: ListType = 'bullet';

  constructor(tabId: number) {
    this.tabId = tabId;
  }

  setImages(images: Array<{ id: string; dataUrl: string }>): void {
    this.imageMap.clear();
    for (const img of images) {
      this.imageMap.set(img.id, img.dataUrl);
    }
  }

  /**
   * Returns true while CdpTransport is dispatching its own mouse clicks (e.g., toolbar menus,
   * color swatches, table picker) plus a short IPC grace window so the content script's
   * `mousedown` listener does not mistakenly trigger user-click auto-pause.
   */
  isSyntheticMouseActive(): boolean {
    return this.activeSyntheticMouseOps > 0 || Date.now() < this.syntheticMouseSuppressUntil;
  }

  private async sleep(ms: number): Promise<void> {
    if (ms <= 0) return;
    await new Promise((r) => setTimeout(r, ms));
  }

  /**
   * Evaluates a script in the page and returns its by-value result (undefined when absent).
   */
  private async evalValue<T>(
    expression: string,
    extraParams: Record<string, unknown> = {},
  ): Promise<T | undefined> {
    const { result } = await this.sendCommand<{ result?: { value?: T } }>('Runtime.evaluate', {
      expression,
      returnByValue: true,
      ...extraParams,
    });
    return result.result?.value;
  }

  /**
   * Sends a rawKeyDown/keyUp pair for a physical key. When `modifiers` is omitted the
   * `modifiers` field is left out of the event (matching the original event shapes).
   */
  private async pressKey(spec: KeySpec, modifiers?: number): Promise<void> {
    const modifierProps = modifiers === undefined ? {} : { modifiers };
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.vk,
      nativeVirtualKeyCode: spec.vk,
      ...modifierProps,
    });
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.vk,
      nativeVirtualKeyCode: spec.vk,
      ...modifierProps,
    });
  }

  /** Explicit rawKeyDown -> char('\r') -> keyUp Enter sequence. */
  private async sendRawEnterCharKeyUp(): Promise<void> {
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    });
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'char',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
      text: '\r',
      unmodifiedText: '\r',
    });
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    });
  }

  private async clearComposition(): Promise<void> {
    await this.sendCommand('Input.imeSetComposition', {
      text: '',
      selectionStart: 0,
      selectionEnd: 0,
    });
  }

  /**
   * Collapses a backward selection to its right edge after a formatting operation.
   * (Link/comment paths use End / Cmd+ArrowRight instead and keep their own logic.)
   */
  private async collapseSelectionRight(settleMs: number): Promise<void> {
    await this.pressKey(KEY_SPECS.arrowRight, 0);
    await this.sleep(settleMs);
  }

  private async isMacPlatform(): Promise<boolean> {
    if (this.isMacCache !== null) return this.isMacCache;
    try {
      const value = await this.evalValue<boolean>(isMacPlatformScript());
      this.isMacCache = Boolean(value);
    } catch {
      this.isMacCache = false;
    }
    return this.isMacCache;
  }

  private async dispatchMouseMove(x: number, y: number): Promise<void> {
    await this.sendCommand('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: Math.round(x),
      y: Math.round(y),
      button: 'none',
      buttons: 0,
    });
  }

  private async dispatchClickAt(x: number, y: number): Promise<void> {
    const cx = Math.round(x);
    const cy = Math.round(y);
    this.activeSyntheticMouseOps += 1;
    this.syntheticMouseSuppressUntil = Date.now() + 500;
    try {
      await this.dispatchMouseMove(cx, cy);
      await this.sendCommand('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 1,
        clickCount: 1,
      });
      await this.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: cx,
        y: cy,
        button: 'left',
        buttons: 0,
        clickCount: 1,
      });
    } finally {
      this.activeSyntheticMouseOps = Math.max(0, this.activeSyntheticMouseOps - 1);
      this.syntheticMouseSuppressUntil = Date.now() + 500;
    }
  }

  private async closeMenusSafely(profile: CdpProfile): Promise<void> {
    await this.pressKey(KEY_SPECS.escape, 0);
    await this.sleep(60);
    await this.pressKey(KEY_SPECS.escape, 0);
    await this.sleep(60);
    await this.prepareFocus(profile);
  }

  private pushLog(entry: CdpLogEntry) {
    if (this.logs.length >= MAX_LOG_ENTRIES) {
      this.logs.shift();
    }
    this.logs.push(entry);
  }

  private sanitizeLogParams(params: Record<string, unknown>): Record<string, unknown> {
    if (typeof params.expression === 'string' && params.expression.length > 240) {
      return {
        ...params,
        expression: `${params.expression.slice(0, 160)}... [truncated ${params.expression.length} chars]`,
      };
    }
    return params;
  }

  async sendCommand<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<{ result: T; rttMs: number }> {
    const start = performance.now();
    try {
      const result = (await chrome.debugger.sendCommand(
        { tabId: this.tabId },
        method,
        params,
      )) as T;
      const rttMs = Math.round(performance.now() - start);
      this.pushLog({
        ts: Date.now(),
        method,
        params: this.sanitizeLogParams(params),
        rttMs,
        ok: true,
      });
      return { result, rttMs };
    } catch (err) {
      const rttMs = Math.round(performance.now() - start);
      const message = err instanceof Error ? err.message : String(err);
      this.pushLog({
        ts: Date.now(),
        method,
        params: this.sanitizeLogParams(params),
        rttMs,
        ok: false,
        error: message,
      });
      throw err;
    }
  }

  async prepareFocus(profile: CdpProfile): Promise<void> {
    if (profile.focusMode === 'emulation' || profile.focusMode === 'both') {
      await this.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    }
    if (profile.focusMode === 'iframeFocus' || profile.focusMode === 'both') {
      await this.evalValue(focusDocsIframeScript());
    }
  }

  async disableFocusEmulation(): Promise<void> {
    try {
      await this.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: false });
    } catch {
      // Ignore if already detached
    }
  }

  async compose(text: string, profile: CdpProfile): Promise<void> {
    if (profile.sendKey229) {
      await this.sendCommand('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'Process',
        windowsVirtualKeyCode: 229,
        nativeVirtualKeyCode: 229,
      });
    }
    await this.sendCommand('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
    if (profile.sendKey229) {
      await this.sendCommand('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Process',
        windowsVirtualKeyCode: 229,
        nativeVirtualKeyCode: 229,
      });
    }
  }

  async commit(text: string, profile: CdpProfile, hasActiveComposition: boolean): Promise<void> {
    if (profile.clearBeforeCommit && hasActiveComposition) {
      await this.clearComposition();
    }
    await this.sendCommand('Input.insertText', { text });
  }

  async cancelComposition(profile: CdpProfile): Promise<void> {
    if (profile.cancelMode === 'escapeKey') {
      await this.pressKey(KEY_SPECS.escape);
      return;
    }
    await this.clearComposition();
  }

  async sendKey(key: string, profile: CdpProfile): Promise<void> {
    if (key === 'Enter') {
      if (profile.enterMode === 'insertText') {
        await this.sendCommand('Input.insertText', { text: '\n' });
        return;
      }
      if (profile.enterMode === 'keyDown_text_keyUp') {
        await this.sendCommand('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13,
          text: '\r',
          unmodifiedText: '\r',
        });
        await this.sendCommand('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          nativeVirtualKeyCode: 13,
        });
        return;
      }
      // Default: rawKeyDown -> char('\r') -> keyUp
      await this.sendRawEnterCharKeyUp();
      return;
    }

    if (key === 'Tab') {
      await this.pressKey(KEY_SPECS.tab);
      return;
    }

    if (key === 'Backspace') {
      await this.pressKey(KEY_SPECS.backspace);
      return;
    }

    await this.sendCommand('Input.insertText', { text: key });
  }

  async sendChar(ch: string, profile: CdpProfile): Promise<void> {
    if (profile.charMode === 'insertText') {
      await this.sendCommand('Input.insertText', { text: ch });
      return;
    }
    const desc = describeAsciiChar(ch);
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: desc.key,
      code: desc.code || undefined,
      windowsVirtualKeyCode: desc.windowsVirtualKeyCode,
      nativeVirtualKeyCode: desc.windowsVirtualKeyCode,
      modifiers: desc.modifiers,
    });
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'char',
      key: desc.key,
      code: desc.code || undefined,
      text: ch,
      unmodifiedText: ch,
      modifiers: desc.modifiers,
    });
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: desc.key,
      code: desc.code || undefined,
      windowsVirtualKeyCode: desc.windowsVirtualKeyCode,
      nativeVirtualKeyCode: desc.windowsVirtualKeyCode,
      modifiers: desc.modifiers,
    });
  }

  async sendUndo(): Promise<void> {
    const isMac = await this.isMacPlatform();
    // Windows/Linux: Ctrl+Z (modifiers=2), macOS: Cmd+Z (modifiers=4)
    await this.pressKey(KEY_SPECS.undo, isMac ? MODIFIER_META : MODIFIER_CTRL);
  }

  async applyFormat(action: FormatAction, profile: CdpProfile): Promise<void> {
    if (action.kind === 'paragraphStyle') {
      await this.applyParagraphStyle(action.style, profile);
      return;
    }
    if (action.kind === 'textColor') {
      await this.applyTextColor(action.color, action.scope, action.charCount ?? 0, profile);
      return;
    }
    if (action.kind === 'insertTable') {
      await this.insertTable(action.rows, action.cols, profile);
      return;
    }
    if (action.kind === 'tableNextCell') {
      await this.pressKey(KEY_SPECS.tab, 0);
      await this.sleep(60);
      return;
    }
    if (action.kind === 'exitTable') {
      await this.pressKey(KEY_SPECS.arrowDown, 0);
      await this.sleep(100);
      return;
    }
    if (action.kind === 'bold') {
      await this.applyBoldBackwardChars(action.charCount, profile);
      return;
    }
    if (action.kind === 'textAlign') {
      await this.applyTextAlign(action.align);
      return;
    }
    if (action.kind === 'cellBgColor') {
      await this.applyCellBgColor(action.color, profile);
      return;
    }
    if (action.kind === 'insertImage') {
      const dataUrl = this.imageMap.get(action.imageId);
      if (!dataUrl) {
        throw new Error(
          `画像「${action.imageId}」が登録されていません。サイドパネルの「画像管理」から画像を登録してください。`,
        );
      }
      await this.insertImage(action.imageId, dataUrl, profile);
      return;
    }
    if (action.kind === 'inlineFormat') {
      await this.applyInlineFormat(action.style, action.scope, action.charCount ?? 0, profile);
      return;
    }
    if (action.kind === 'highlightColor') {
      await this.applyHighlightColor(action.color, action.scope, action.charCount ?? 0, profile);
      return;
    }
    if (action.kind === 'fontSize') {
      await this.applyFontSize(action.size, action.scope, action.charCount ?? 0, profile);
      return;
    }
    if (action.kind === 'listStart') {
      await this.applyListStart(action.listType, profile);
      return;
    }
    if (action.kind === 'listIndent') {
      await this.applyListIndent(action.delta);
      return;
    }
    if (action.kind === 'listExit') {
      await this.applyListExit(action.lastIndent, profile);
      return;
    }
    if (action.kind === 'insertLink') {
      await this.applyInsertLink(action.url, action.charCount, profile);
      return;
    }
    if (action.kind === 'addComment') {
      await this.applyAddComment(action.comment, action.charCount, profile);
    }
  }

  private async applyParagraphStyle(style: ParagraphStyle, profile: CdpProfile): Promise<void> {
    const shortcutDigits: Partial<Record<ParagraphStyle, number>> = {
      normal: 0,
      heading1: 1,
      heading2: 2,
      heading3: 3,
      heading4: 4,
    };

    const applyViaShortcutFallback = async (reason: string): Promise<boolean> => {
      const digit = shortcutDigits[style];
      if (digit === undefined) return false;
      const isMac = await this.isMacPlatform();
      // CDP modifiers bitmask: Alt=1, Ctrl=2, Meta=4, Shift=8
      const modifiers = isMac
        ? MODIFIER_META + MODIFIER_ALT
        : MODIFIER_CTRL + MODIFIER_ALT;
      this.pushLog({
        ts: Date.now(),
        method: 'cdp.styleViaShortcutFallback',
        params: { style, digit, reason },
        rttMs: 0,
        ok: true,
      });
      await this.pressKey(digitKeySpec(digit), modifiers);
      await this.sleep(220);
      await this.prepareFocus(profile);
      return true;
    };

    // Prefer the Styles toolbar dropdown (#headingStyleSelect) for ALL styles.
    // On Windows, Ctrl+Alt+digit (AltGr) leaves Google Docs's Closure shortcut handler in a state
    // that swallows the immediately following Shift+ArrowLeft keystroke, whereas clicking the
    // Styles dropdown + prepareFocus avoids AltGr completely.
    const btnPos = await this.findVisibleToolbarButtonPos(PARAGRAPH_STYLE_BUTTON_SELECTORS);

    if (!btnPos) {
      if (await applyViaShortcutFallback('toolbar_button_not_found')) return;
      throw new Error(
        'ツールバーの「スタイル」メニューが見つかりません。Google ドキュメントのツールバーが表示されているか確認してください。',
      );
    }

    await this.dispatchClickAt(btnPos.x, btnPos.y);
    await this.sleep(220);

    const itemPos = await this.evalValue<{ x: number; y: number } | null>(
      paragraphStyleMenuItemScript(style),
    );
    if (!itemPos) {
      await this.closeMenusSafely(profile);
      if (await applyViaShortcutFallback('dropdown_item_not_found')) return;
      throw new Error(`スタイルメニュー内に「${style}」が見つかりませんでした。`);
    }

    await this.dispatchClickAt(itemPos.x, itemPos.y);
    await this.sleep(180);
    await this.prepareFocus(profile);
    this.pushLog({
      ts: Date.now(),
      method: 'cdp.styleViaDropdown',
      params: { style },
      rttMs: 0,
      ok: true,
    });
  }

  private async clickColorPaletteSwatch(hexColor: string, profile: CdpProfile): Promise<void> {
    const cleanHex = hexColor.replace(/^#/, '').toLowerCase();
    const targetR = Number.parseInt(cleanHex.slice(0, 2), 16);
    const targetG = Number.parseInt(cleanHex.slice(2, 4), 16);
    const targetB = Number.parseInt(cleanHex.slice(4, 6), 16);

    // Find exact RGB swatch (or nearest built-in swatch) inside the visible color palette popup
    const swatch = await this.evalValue<{ x: number; y: number; dist: number } | null>(
      colorPaletteSwatchScript(targetR, targetG, targetB),
    );
    if (!swatch) {
      await this.closeMenusSafely(profile);
      throw new Error(`カラーパレット内で色（${hexColor}）が見つかりませんでした。`);
    }

    await this.dispatchClickAt(swatch.x, swatch.y);
  }

  private async findVisibleToolbarButtonPos(
    selectors: readonly string[],
  ): Promise<{ x: number; y: number } | null> {
    const pos = await this.evalValue<{ x: number; y: number } | null>(
      findVisibleToolbarButtonScript(selectors),
    );
    return pos ?? null;
  }

  private async closeOverflowToolbarIfOpen(): Promise<void> {
    const pos = await this.evalValue<{ x: number; y: number } | null>(
      overflowToolbarButtonScript(),
    );
    if (pos) {
      await this.dispatchClickAt(pos.x, pos.y);
      await this.sleep(100);
    }
  }

  private async selectBackwardChars(charCount: number): Promise<void> {
    if (charCount <= 0) return;
    for (let i = 0; i < charCount; i++) {
      await this.pressKey(KEY_SPECS.arrowLeft, MODIFIER_SHIFT);
      await this.sleep(18);
    }
    await this.sleep(80);
  }

  private async findToolbarButtonWithOverflow(
    selectors: readonly string[],
  ): Promise<{ x: number; y: number; openedOverflow: boolean } | null> {
    const directPos = await this.findVisibleToolbarButtonPos(selectors);
    if (directPos) {
      return { ...directPos, openedOverflow: false };
    }
    // Overflow toolbar fallback (#moreButton) when window is narrow (e.g. side panel open)
    const morePos = await this.findVisibleToolbarButtonPos(MORE_BUTTON_SELECTORS);
    if (!morePos) return null;
    await this.dispatchClickAt(morePos.x, morePos.y);
    await this.sleep(220);
    const overflowPos = await this.findVisibleToolbarButtonPos(selectors);
    return overflowPos ? { ...overflowPos, openedOverflow: true } : null;
  }

  private async applyTextColor(
    hexColor: string,
    scope: 'backwardChars' | 'paragraph' | 'cursor',
    charCount: number,
    profile: CdpProfile,
  ): Promise<void> {
    const hasSelection = scope === 'paragraph' || (scope === 'backwardChars' && charCount > 0);
    if (scope === 'paragraph') {
      // Select from cursor to beginning of current line:
      // Windows/Linux: Shift+Home (modifiers=8, vk=36), macOS: Cmd+Shift+ArrowLeft (modifiers=12, vk=37)
      const isMac = await this.isMacPlatform();
      if (isMac) {
        await this.pressKey(KEY_SPECS.arrowLeft, MODIFIER_META + MODIFIER_SHIFT);
      } else {
        await this.pressKey(KEY_SPECS.home, MODIFIER_SHIFT);
      }
      await this.sleep(90);
    } else if (scope === 'backwardChars' && charCount > 0) {
      await this.selectBackwardChars(charCount);
    }

    // Open text color palette via toolbar button (#textColorButton)
    const btnPos = await this.findVisibleToolbarButtonPos(TEXT_COLOR_BUTTON_SELECTORS);
    if (!btnPos) {
      if (hasSelection) {
        await this.pressKey(KEY_SPECS.arrowRight, 0);
      }
      throw new Error(
        'ツールバーの「テキストの色」ボタンが見つかりません。Google ドキュメントのツールバーが表示されているか確認してください。',
      );
    }

    await this.dispatchClickAt(btnPos.x, btnPos.y);
    await this.sleep(220);

    try {
      await this.clickColorPaletteSwatch(hexColor, profile);
    } catch (err) {
      if (hasSelection) {
        await this.pressKey(KEY_SPECS.arrowRight, 0);
      }
      throw err;
    }

    await this.sleep(140);
    await this.prepareFocus(profile);

    if (hasSelection) {
      // Collapse selection to the right edge so subsequent typing continues cleanly
      await this.collapseSelectionRight(60);
    }
  }

  private async applyTextAlign(align: TextAlign): Promise<void> {
    const isMac = await this.isMacPlatform();
    // Windows/Linux: Ctrl+Shift (2+8=10), macOS: Cmd+Shift (4+8=12)
    const modifiers = isMac
      ? MODIFIER_META + MODIFIER_SHIFT
      : MODIFIER_CTRL + MODIFIER_SHIFT;
    const spec = TEXT_ALIGN_KEY_SPECS[align];
    await this.pressKey(spec, modifiers);
    await this.sleep(100);
  }

  private async applyCellBgColor(hexColor: string, profile: CdpProfile): Promise<void> {
    const btnPos = await this.findToolbarButtonWithOverflow(CELL_BG_COLOR_BUTTON_SELECTORS);

    if (!btnPos) {
      await this.closeMenusSafely(profile);
      throw new Error(
        'ツールバーの「背景色」ボタンが見つかりません。表のセル内にカーソルがあるか、Google ドキュメントのツールバーが表示されているか確認してください。',
      );
    }

    try {
      await this.dispatchClickAt(btnPos.x, btnPos.y);
      await this.sleep(220);
      await this.clickColorPaletteSwatch(hexColor, profile);
      await this.sleep(140);
    } finally {
      if (btnPos.openedOverflow) {
        await this.closeOverflowToolbarIfOpen();
      }
      await this.prepareFocus(profile);
    }
  }

  private async applyBoldBackwardChars(charCount: number, profile: CdpProfile): Promise<void> {
    if (charCount <= 0) return;
    await this.applyInlineFormat('bold', 'backwardChars', charCount, profile);
  }

  private async toggleStrikethroughViaMenu(profile: CdpProfile): Promise<void> {
    const formatMenuPos = await this.findVisibleToolbarButtonPos(FORMAT_MENU_BUTTON_SELECTORS);
    if (!formatMenuPos) {
      throw new Error(
        'メニューバーの「表示形式」メニューが見つかりません。Google ドキュメントの上部メニューが表示されているか確認してください。',
      );
    }

    await this.dispatchClickAt(formatMenuPos.x, formatMenuPos.y);
    await this.sleep(260);

    const textItemPos = await this.evalValue<{ x: number; y: number } | null>(
      formatMenuTextItemScript(),
    );
    if (!textItemPos) {
      await this.closeMenusSafely(profile);
      throw new Error('「表示形式」メニュー内に「テキスト」が見つかりませんでした。');
    }

    await this.dispatchMouseMove(textItemPos.x, textItemPos.y);
    await this.sleep(260);

    const strikePos = await this.evalValue<{ x: number; y: number } | null>(
      strikethroughMenuItemScript(),
    );
    if (!strikePos) {
      await this.closeMenusSafely(profile);
      throw new Error('「表示形式 → テキスト」内に「取り消し線」が見つかりませんでした。');
    }

    await this.dispatchClickAt(strikePos.x, strikePos.y);
    await this.sleep(140);
    await this.prepareFocus(profile);
  }

  private async isToolbarFormatPressed(style: 'bold' | 'italic' | 'underline'): Promise<boolean | null> {
    const value = await this.evalValue<boolean | null>(
      toolbarFormatPressedScript(TOOLBAR_FORMAT_BUTTON_SELECTORS[style]),
    );
    return value ?? null;
  }

  private async applyInlineFormat(
    style: InlineStyleKind,
    scope: 'backwardChars' | 'cursor',
    charCount: number,
    profile: CdpProfile,
  ): Promise<void> {
    const hasSelection = scope === 'backwardChars' && charCount > 0;
    if (hasSelection) {
      await this.selectBackwardChars(charCount);
    } else if (scope === 'cursor' && (style === 'bold' || style === 'italic' || style === 'underline')) {
      // Idempotent cursor-off check: only toggle if toolbar indicates the style is currently ON
      const pressed = await this.isToolbarFormatPressed(style);
      if (pressed === false) {
        return;
      }
    }

    const isMac = await this.isMacPlatform();
    const modifier = isMac ? MODIFIER_META : MODIFIER_CTRL;
    if (style === 'bold') {
      await this.pressKey(KEY_SPECS.bold, modifier);
      await this.sleep(80);
    } else if (style === 'italic') {
      await this.pressKey(KEY_SPECS.italic, modifier);
      await this.sleep(80);
    } else if (style === 'underline') {
      await this.pressKey(KEY_SPECS.underline, modifier);
      await this.sleep(80);
    } else if (style === 'strike') {
      await this.toggleStrikethroughViaMenu(profile);
    }

    if (hasSelection) {
      await this.collapseSelectionRight(50);
    }
  }

  private async clickHighlightNoneButton(profile: CdpProfile): Promise<void> {
    const pos = await this.evalValue<{ x: number; y: number } | null>(
      highlightNoneButtonScript(),
    );
    if (!pos) {
      await this.closeMenusSafely(profile);
      throw new Error('ハイライトカラーポップアップ内の「なし」ボタンが見つかりませんでした。');
    }
    await this.dispatchClickAt(pos.x, pos.y);
  }

  private async applyHighlightColor(
    color: string | null,
    scope: 'backwardChars' | 'cursor',
    charCount: number,
    profile: CdpProfile,
  ): Promise<void> {
    const hasSelection = scope === 'backwardChars' && charCount > 0;
    if (hasSelection) {
      await this.selectBackwardChars(charCount);
    }

    const btnPos = await this.findToolbarButtonWithOverflow(HIGHLIGHT_COLOR_BUTTON_SELECTORS);
    if (!btnPos) {
      await this.closeMenusSafely(profile);
      if (hasSelection) {
        await this.pressKey(KEY_SPECS.arrowRight, 0);
      }
      throw new Error(
        'ツールバーの「ハイライトの色」ボタンが見つかりません。Google ドキュメントのツールバーが表示されているか確認してください。',
      );
    }

    await this.dispatchClickAt(btnPos.x, btnPos.y);
    await this.sleep(220);

    try {
      if (color === null) {
        await this.clickHighlightNoneButton(profile);
      } else {
        await this.clickColorPaletteSwatch(color, profile);
      }
    } catch (err) {
      if (btnPos.openedOverflow) {
        await this.closeOverflowToolbarIfOpen();
      }
      if (hasSelection) {
        await this.pressKey(KEY_SPECS.arrowRight, 0);
      }
      throw err;
    }

    await this.sleep(140);
    if (btnPos.openedOverflow) {
      await this.closeOverflowToolbarIfOpen();
    }
    await this.prepareFocus(profile);

    if (hasSelection) {
      await this.collapseSelectionRight(60);
    }
  }

  private async applyFontSize(
    size: number,
    scope: 'backwardChars' | 'cursor',
    charCount: number,
    profile: CdpProfile,
  ): Promise<void> {
    const hasSelection = scope === 'backwardChars' && charCount > 0;
    if (hasSelection) {
      await this.selectBackwardChars(charCount);
    }

    const inputPos = await this.findToolbarButtonWithOverflow(FONT_SIZE_INPUT_SELECTORS);
    if (!inputPos) {
      await this.closeMenusSafely(profile);
      if (hasSelection) {
        await this.pressKey(KEY_SPECS.arrowRight, 0);
      }
      throw new Error(
        'ツールバーの「フォント サイズ」入力欄が見つかりません。Google ドキュメントのツールバーが表示されているか確認してください。',
      );
    }

    await this.dispatchClickAt(inputPos.x, inputPos.y);
    await this.sleep(120);

    // Focus and select ONLY the font-size <input> via DOM (never send Ctrl+A via CDP, which can
    // accidentally select the whole Google Docs document if the combobox loses focus).
    const focusResult = await this.evalValue<{ ok: boolean }>(fontSizeInputFocusScript());

    if (!focusResult?.ok) {
      await this.prepareFocus(profile);
      if (hasSelection) {
        await this.pressKey(KEY_SPECS.arrowRight, 0);
      }
      throw new Error('ツールバーの「フォント サイズ」入力欄にフォーカスできませんでした。');
    }

    await this.pressKey(KEY_SPECS.backspace, 0);
    await this.sleep(40);
    for (const ch of String(size)) {
      await this.sendChar(ch, profile);
      await this.sleep(25);
    }
    await this.sleep(60);
    // Always dispatch explicit Enter keystrokes (independent of profile.enterMode) to commit combobox
    await this.sendRawEnterCharKeyUp();
    await this.sleep(180);
    if (inputPos.openedOverflow) {
      await this.closeOverflowToolbarIfOpen();
    }
    await this.prepareFocus(profile);

    if (hasSelection) {
      await this.collapseSelectionRight(60);
    }
  }

  private async findListToggleButton(
    listType: ListType,
  ): Promise<{ x: number; y: number; pressed: boolean; openedOverflow: boolean } | null> {
    const queryFn = listToggleButtonScript(listType);

    const evalBtn = async () => {
      const value = await this.evalValue<{ x: number; y: number; pressed: boolean } | null>(
        queryFn,
      );
      return value ?? null;
    };

    const direct = await evalBtn();
    if (direct) return { ...direct, openedOverflow: false };

    // Open overflow toolbar (#moreButton) when list buttons are collapsed on narrower windows
    const morePos = await this.findVisibleToolbarButtonPos(MORE_BUTTON_SELECTORS);
    if (!morePos) return null;
    await this.dispatchClickAt(morePos.x, morePos.y);
    await this.sleep(220);
    const overflowBtn = await evalBtn();
    if (overflowBtn) {
      return { ...overflowBtn, openedOverflow: true };
    }
    await this.closeOverflowToolbarIfOpen();
    return null;
  }

  private async applyListStart(listType: ListType, profile: CdpProfile): Promise<void> {
    this.lastStartedListType = listType;
    const btn = await this.findListToggleButton(listType);
    if (btn) {
      try {
        if (!btn.pressed) {
          await this.dispatchClickAt(btn.x, btn.y);
          await this.sleep(180);
        }
      } finally {
        if (btn.openedOverflow) {
          await this.closeOverflowToolbarIfOpen();
        }
      }
      await this.prepareFocus(profile);
      return;
    }

    // Shortcut fallback if toolbar button was not found
    const isMac = await this.isMacPlatform();
    const modifiers = isMac
      ? MODIFIER_META + MODIFIER_SHIFT
      : MODIFIER_CTRL + MODIFIER_SHIFT;
    if (listType === 'bullet') {
      await this.pressKey(digitKeySpec(8), modifiers);
    } else {
      await this.pressKey(digitKeySpec(7), modifiers);
    }
    await this.sleep(150);
    await this.prepareFocus(profile);
  }

  private async applyListIndent(delta: number): Promise<void> {
    if (delta > 0) {
      for (let i = 0; i < delta; i++) {
        await this.pressKey(KEY_SPECS.tab, 0);
        await this.sleep(80);
      }
    } else if (delta < 0) {
      const steps = Math.abs(delta);
      for (let i = 0; i < steps; i++) {
        await this.pressKey(KEY_SPECS.tab, MODIFIER_SHIFT);
        await this.sleep(80);
      }
    }
  }

  private async applyListExit(lastIndent: number, profile: CdpProfile): Promise<void> {
    // 1. Move to a fresh empty list item on the next line
    await this.sendKey('Enter', profile);
    await this.sleep(160);

    // 2. Toggle the active list toolbar button OFF — works cleanly at ANY nesting depth
    //    without leaving stray empty numbered items behind.
    let openedOverflow = false;
    try {
      const primary = await this.findListToggleButton(this.lastStartedListType);
      if (primary?.openedOverflow) openedOverflow = true;
      if (primary?.pressed) {
        await this.dispatchClickAt(primary.x, primary.y);
        await this.sleep(180);
        return;
      }
      const otherType: ListType = this.lastStartedListType === 'bullet' ? 'ordered' : 'bullet';
      const secondary = await this.findListToggleButton(otherType);
      if (secondary?.openedOverflow) openedOverflow = true;
      if (secondary?.pressed) {
        await this.dispatchClickAt(secondary.x, secondary.y);
        await this.sleep(180);
        return;
      }

      // Fallback: press Enter (lastIndent + 1) more times if toolbar button was unavailable
      const extraEnters = Math.max(0, lastIndent) + 1;
      for (let i = 0; i < extraEnters; i++) {
        await this.sendKey('Enter', profile);
        await this.sleep(220);
      }
    } finally {
      if (openedOverflow) {
        await this.closeOverflowToolbarIfOpen();
      }
      await this.prepareFocus(profile);
    }
  }

  private async applyInsertLink(
    url: string,
    charCount: number,
    profile: CdpProfile,
  ): Promise<void> {
    if (charCount <= 0) return;
    await this.selectBackwardChars(charCount);

    const btnPos = await this.findToolbarButtonWithOverflow(INSERT_LINK_BUTTON_SELECTORS);
    if (btnPos) {
      await this.dispatchClickAt(btnPos.x, btnPos.y);
    } else {
      const isMac = await this.isMacPlatform();
      await this.pressKey(KEY_SPECS.insertLink, isMac ? MODIFIER_META : MODIFIER_CTRL);
    }

    await this.sleep(280);

    const inputPos = await this.evalValue<{ x: number; y: number } | null>(
      insertLinkInputLookupScript(),
    );
    if (!inputPos) {
      await this.closeMenusSafely(profile);
      await this.pressKey(KEY_SPECS.arrowRight, 0);
      await this.sleep(50);
      throw new Error('リンク挿入ダイアログの URL 入力欄が見つかりませんでした。');
    }

    await this.dispatchClickAt(inputPos.x, inputPos.y);
    await this.sleep(80);

    const focusResult = await this.evalValue<{ ok: boolean }>(insertLinkInputFocusScript());
    if (!focusResult?.ok) {
      await this.closeMenusSafely(profile);
      await this.pressKey(KEY_SPECS.arrowRight, 0);
      await this.sleep(50);
      throw new Error('リンク挿入ダイアログの URL 入力欄にフォーカスできませんでした。');
    }

    await this.pressKey(KEY_SPECS.backspace, 0);
    await this.sleep(40);
    await this.sendCommand('Input.insertText', { text: url });
    await this.sleep(180);

    const applyPos = await this.evalValue<{ x: number; y: number } | null>(
      insertLinkApplyButtonScript(),
    );
    if (applyPos) {
      await this.dispatchClickAt(applyPos.x, applyPos.y);
    } else {
      await this.sendKey('Enter', profile);
    }

    await this.sleep(200);
    if (btnPos?.openedOverflow) {
      await this.closeOverflowToolbarIfOpen();
    }
    await this.prepareFocus(profile);
    // Google Docs collapses selection after clicking "適用" in the link dialog; use End (Win/Linux)
    // or Cmd+ArrowRight (Mac) so a link at the end of a table cell never steps out of the cell.
    const isMacAfterLink = await this.isMacPlatform();
    if (isMacAfterLink) {
      await this.pressKey(KEY_SPECS.arrowRight, MODIFIER_META);
    } else {
      await this.pressKey(KEY_SPECS.end, 0);
    }
    await this.sleep(70);

    this.pushLog({
      ts: Date.now(),
      method: 'cdp.insertLink',
      params: { url, charCount },
      rttMs: 0,
      ok: true,
    });
  }

  private async applyAddComment(
    comment: string,
    charCount: number,
    profile: CdpProfile,
  ): Promise<void> {
    if (charCount <= 0) return;
    await this.selectBackwardChars(charCount);

    const cleanupDomMarkers = async () => {
      try {
        await this.evalValue(commentCleanupMarkersScript());
      } catch {
        // Ignore cleanup errors if tab navigated/detached
      }
    };

    // Tag any existing visible comment/reply inputs BEFORE clicking "Add comment"
    // so we NEVER accidentally type into an older comment's reply or draft box.
    await this.evalValue(commentTagPreexistingScript());

    const btnPos = await this.findToolbarButtonWithOverflow(ADD_COMMENT_BUTTON_SELECTORS);
    if (!btnPos) {
      await cleanupDomMarkers();
      await this.closeMenusSafely(profile);
      await this.pressKey(KEY_SPECS.arrowRight, 0);
      await this.sleep(50);
      throw new Error(
        'ツールバーの「コメントを追加」ボタンが見つかりません。Google ドキュメントのツールバーが表示されているか確認してください。',
      );
    }

    try {
      await this.dispatchClickAt(btnPos.x, btnPos.y);

      // Poll up to 1.4s for the NEWLY created (or newly focused) comment input box
      let boxInfo: { x: number; y: number; inViewport: boolean; alreadyFocused: boolean } | null =
        null;
      for (let attempt = 0; attempt < 12; attempt++) {
        await this.sleep(attempt === 0 ? 280 : 100);
        const boxValue = await this.evalValue<{
          x: number;
          y: number;
          inViewport: boolean;
          alreadyFocused: boolean;
        } | null>(commentBoxScript());
        if (boxValue) {
          boxInfo = boxValue;
          break;
        }
      }

      if (!boxInfo) {
        await this.closeMenusSafely(profile);
        await this.pressKey(KEY_SPECS.arrowRight, 0);
        await this.sleep(50);
        throw new Error('新規コメント入力欄が見つかりませんでした。');
      }

      if (!boxInfo.alreadyFocused) {
        if (boxInfo.inViewport) {
          await this.dispatchClickAt(boxInfo.x, boxInfo.y);
          await this.sleep(100);
        }
      }

      const focusResult = await this.evalValue<{ ok: boolean }>(commentInputFocusScript());
      if (!focusResult?.ok) {
        await this.closeMenusSafely(profile);
        await this.pressKey(KEY_SPECS.arrowRight, 0);
        await this.sleep(50);
        throw new Error('コメント入力欄にフォーカスできませんでした。');
      }

      await this.sendCommand('Input.insertText', { text: comment });
      await this.sleep(200);

      // Helper to verify whether our active comment draft was actually submitted/closed
      const isCommentDraftClosed = async (): Promise<boolean> => {
        return (await this.evalValue<boolean>(commentDraftClosedScript())) === true;
      };

      // Find the enabled submit button SCOPED STRICTLY to the active comment card
      let submitInfo: { x: number; y: number; inViewport: boolean } | null = null;
      for (let attempt = 0; attempt < 10; attempt++) {
        const submitValue = await this.evalValue<{
          x: number;
          y: number;
          inViewport: boolean;
        } | null>(commentSubmitButtonScript());
        if (submitValue) {
          submitInfo = submitValue;
          break;
        }
        await this.sleep(100);
      }

      const isMac = await this.isMacPlatform();
      if (submitInfo?.inViewport) {
        await this.dispatchClickAt(submitInfo.x, submitInfo.y);
      } else {
        // Button is off-screen (e.g. narrow window with sidepanel): submit via Ctrl/Cmd+Enter
        await this.pressKey(KEY_SPECS.enter, isMac ? MODIFIER_META : MODIFIER_CTRL);
      }

      let posted = false;
      for (let i = 0; i < 12; i++) {
        await this.sleep(120);
        if (await isCommentDraftClosed()) {
          posted = true;
          break;
        }
      }

      // Fallback retry if first submission attempt did not close the draft
      if (!posted) {
        await this.evalValue(commentRetryClickScript(), { userGesture: true });
        for (let i = 0; i < 10; i++) {
          await this.sleep(120);
          if (await isCommentDraftClosed()) {
            posted = true;
            break;
          }
        }
      }

      if (!posted) {
        // Dismiss unposted draft so it can NEVER poison subsequent comments or jump the cursor
        await this.pressKey(KEY_SPECS.escape, 0);
        await this.sleep(120);
        await this.prepareFocus(profile);
        throw new Error(
          'コメントの投稿を確認できませんでした（下書きが閉じませんでした）。Google ドキュメントの画面幅を少し広げてから再開してください。',
        );
      }

      await this.sleep(120);
      if (btnPos.openedOverflow) {
        await this.closeOverflowToolbarIfOpen();
      }
      await this.prepareFocus(profile);
      await this.sleep(80);
      // Use End (Win/Linux) / Cmd+ArrowRight (Mac) instead of bare ArrowRight so that if Google Docs
      // already collapsed the selection at the end of a table cell, we NEVER step into the next cell.
      if (isMac) {
        await this.pressKey(KEY_SPECS.arrowRight, MODIFIER_META);
      } else {
        await this.pressKey(KEY_SPECS.end, 0);
      }
      await this.sleep(70);

      this.pushLog({
        ts: Date.now(),
        method: 'cdp.addComment',
        params: { length: comment.length, charCount },
        rttMs: 0,
        ok: true,
      });
    } finally {
      await cleanupDomMarkers();
    }
  }

  private async readDimensionPickerInfo(): Promise<{
    left: number;
    top: number;
    pitchX: number;
    pitchY: number;
    curCols: number | null;
    curRows: number | null;
  } | null> {
    const value = await this.evalValue<{
      left: number;
      top: number;
      pitchX: number;
      pitchY: number;
      curCols: number | null;
      curRows: number | null;
    } | null>(dimensionPickerInfoScript());
    return value ?? null;
  }

  private async insertTable(rows: number, cols: number, profile: CdpProfile): Promise<void> {
    const targetRows = Math.max(1, Math.min(20, rows));
    const targetCols = Math.max(1, Math.min(20, cols));

    const insertMenuPos = await this.evalValue<{ x: number; y: number } | null>(
      insertMenuButtonScript(),
    );
    if (!insertMenuPos) {
      throw new Error(
        'メニューバーの「挿入」メニューが見つかりません。Google ドキュメントの上部メニューが表示されているか確認してください。',
      );
    }

    await this.dispatchClickAt(insertMenuPos.x, insertMenuPos.y);
    await this.sleep(300);

    const tableItem = await this.evalValue<{
      pos: { x: number; y: number } | null;
      sampleLabels: string[];
    }>(insertTableMenuItemScript());
    const tableItemPos = tableItem?.pos ?? null;
    if (!tableItemPos) {
      const seen = tableItem?.sampleLabels ?? [];
      await this.closeMenusSafely(profile);
      throw new Error(
        `「挿入」メニュー内に「表」が見つかりませんでした（検出項目: ${seen.join(', ') || 'なし'}）。`,
      );
    }

    await this.dispatchMouseMove(tableItemPos.x, tableItemPos.y);
    await this.sleep(280);

    let pickerInfo = await this.readDimensionPickerInfo();
    if (!pickerInfo) {
      await this.dispatchMouseMove(tableItemPos.x + 8, tableItemPos.y);
      await this.sleep(200);
      pickerInfo = await this.readDimensionPickerInfo();
    }

    if (!pickerInfo) {
      await this.closeMenusSafely(profile);
      throw new Error('「表」のマス目ピッカーが開きませんでした。');
    }

    const totalSteps = Math.max(targetRows, targetCols);
    let curX = pickerInfo.left + 0.5 * pickerInfo.pitchX;
    let curY = pickerInfo.top + 0.5 * pickerInfo.pitchY;

    for (let step = 1; step <= totalSteps; step++) {
      const c = Math.min(targetCols, step);
      const r = Math.min(targetRows, step);
      curX = pickerInfo.left + (c - 0.5) * pickerInfo.pitchX;
      curY = pickerInfo.top + (r - 0.5) * pickerInfo.pitchY;
      await this.dispatchMouseMove(curX, curY);
      await this.sleep(step === totalSteps ? 70 : 35);
    }

    let updatedInfo = await this.readDimensionPickerInfo();
    for (let attempt = 0; attempt < 6; attempt++) {
      if (
        !updatedInfo ||
        updatedInfo.curCols === null ||
        updatedInfo.curRows === null ||
        (updatedInfo.curCols === targetCols && updatedInfo.curRows === targetRows)
      ) {
        break;
      }

      const colDiff = targetCols - updatedInfo.curCols;
      const rowDiff = targetRows - updatedInfo.curRows;
      if (colDiff !== 0) {
        const stepX =
          Math.abs(colDiff) === 1
            ? Math.sign(colDiff) * updatedInfo.pitchX * 0.55
            : colDiff * updatedInfo.pitchX;
        curX += stepX;
      }
      if (rowDiff !== 0) {
        const stepY =
          Math.abs(rowDiff) === 1
            ? Math.sign(rowDiff) * updatedInfo.pitchY * 0.55
            : rowDiff * updatedInfo.pitchY;
        curY += stepY;
      }

      await this.dispatchMouseMove(curX, curY);
      await this.sleep(55);
      updatedInfo = await this.readDimensionPickerInfo();
    }

    if (
      updatedInfo &&
      updatedInfo.curCols !== null &&
      updatedInfo.curRows !== null &&
      (updatedInfo.curCols !== targetCols || updatedInfo.curRows !== targetRows)
    ) {
      await this.closeMenusSafely(profile);
      throw new Error(
        `表のサイズ指定（${targetRows}×${targetCols}）に失敗しました（現在: ${updatedInfo.curRows}×${updatedInfo.curCols}）。`,
      );
    }

    await this.dispatchClickAt(curX, curY);
    await this.sleep(300);
    await this.prepareFocus(profile);
  }

  private async insertImage(
    imageId: string,
    dataUrl: string,
    profile: CdpProfile,
  ): Promise<void> {
    await this.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });

    try {
      await this.sendCommand('Browser.grantPermissions', {
        origin: 'https://docs.google.com',
        permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
      });
    } catch {
      // Ignore if Chrome restricts Browser.* on tab debugger
    }

    const { result: clipEval } = await this.sendCommand<{
      result?: { value?: { ok: boolean; error?: string } };
      exceptionDetails?: { text?: string };
    }>('Runtime.evaluate', {
      expression: copyImageToClipboardScript(dataUrl),
      awaitPromise: true,
      userGesture: true,
      returnByValue: true,
    });

    const clipResult = clipEval.result?.value;
    if (!clipResult?.ok) {
      const detail =
        clipResult?.error ||
        clipEval.exceptionDetails?.text ||
        'クリップボードへの書き込み結果を取得できませんでした';
      throw new Error(
        `画像「${imageId}」をクリップボードへ書き込めませんでした: ${detail}`,
      );
    }

    await this.prepareFocus(profile);
    await this.sleep(120);

    const isMac = await this.isMacPlatform();
    const pasteMod = isMac ? MODIFIER_META : MODIFIER_CTRL;
    // Include `commands: ['paste']` so Chromium executes the native clipboard Paste command
    // and fires the trusted `paste` event on Google Docs's texteventtarget iframe.
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: 'v',
      code: 'KeyV',
      windowsVirtualKeyCode: 86,
      nativeVirtualKeyCode: 86,
      modifiers: pasteMod,
      commands: ['paste'],
    });
    await this.sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'v',
      code: 'KeyV',
      windowsVirtualKeyCode: 86,
      nativeVirtualKeyCode: 86,
      modifiers: pasteMod,
    });

    // Scale upload wait with PNG data size (1.2s..3.5s)
    const uploadWaitMs = Math.min(3500, Math.max(1200, Math.round(900 + dataUrl.length / 400)));
    await this.sleep(uploadWaitMs);
    await this.prepareFocus(profile);
    this.pushLog({
      ts: Date.now(),
      method: 'cdp.insertImage',
      params: { imageId },
      rttMs: 0,
      ok: true,
    });
  }

  /**
   * Fetches the current Google Docs plain text from the Service Worker context.
   * Running fetch in the SW (with host_permissions for docs.google.com and googleusercontent.com)
   * avoids the page-context CORS block triggered when /export?format=txt redirects to googleusercontent.com.
   * Retries with backoff on HTTP 429 rate limiting. Normalizes BOM and CRLF -> LF.
   */
  async fetchDocsExportText(docId: string, exportUrl?: string): Promise<string> {
    const safeDocId = docId.replace(/[^a-zA-Z0-9_-]/g, '');
    const targetUrl =
      exportUrl ?? `https://docs.google.com/document/d/${safeDocId}/export?format=txt`;
    const backoffMs = [4000, 8000, 15000];

    for (let attempt = 0; attempt <= backoffMs.length; attempt++) {
      const start = performance.now();
      try {
        const res = await fetch(targetUrl, {
          credentials: 'include',
          cache: 'no-store',
          redirect: 'follow',
        });
        const rttMs = Math.round(performance.now() - start);
        if (res.status === 429 && attempt < backoffMs.length) {
          const retryAfterSec = Number(res.headers.get('retry-after'));
          const waitMs =
            Number.isFinite(retryAfterSec) && retryAfterSec > 0
              ? Math.min(30000, retryAfterSec * 1000)
              : backoffMs[attempt];
          this.pushLog({
            ts: Date.now(),
            method: 'sw.fetchDocsExport',
            params: { url: targetUrl, status: 429, retryInMs: waitMs, attempt: attempt + 1 },
            rttMs,
            ok: false,
            error: `HTTP 429 (retrying in ${waitMs}ms)`,
          });
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }
        if (!res.ok) {
          throw new Error(`Docs export HTTP ${res.status}`);
        }
        const contentType = res.headers.get('content-type') ?? '';
        if (
          res.url.includes('accounts.google.com') ||
          contentType.toLowerCase().includes('text/html')
        ) {
          throw new Error(
            'Docs export がログイン画面または HTML を返しました。Google ドキュメントにログイン済みか確認してください。',
          );
        }
        const raw = await res.text();
        this.pushLog({
          ts: Date.now(),
          method: 'sw.fetchDocsExport',
          params: { url: targetUrl, length: raw.length },
          rttMs,
          ok: true,
        });
        return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
      } catch (err) {
        const rttMs = Math.round(performance.now() - start);
        const message = err instanceof Error ? err.message : String(err);
        this.pushLog({
          ts: Date.now(),
          method: 'sw.fetchDocsExport',
          params: { url: targetUrl, attempt: attempt + 1 },
          rttMs,
          ok: false,
          error: message,
        });
        throw err;
      }
    }
    throw new Error('Docs export HTTP 429');
  }

  /**
   * Inspects the Docs page DOM for read-only / suggesting mode hints and input iframe presence.
   */
  async checkDocsPageStatus(): Promise<DocsPageStatus> {
    const status = await this.evalValue<DocsPageStatus>(docsPageStatusScript());
    return (
      status ?? {
        docId: null,
        hasTextEventTarget: false,
        isReadOnlyHint: false,
        isSuggestingHint: false,
      }
    );
  }

  getLogs(): CdpLogEntry[] {
    return [...this.logs];
  }

  clearLogs(): void {
    this.logs.length = 0;
  }
}
