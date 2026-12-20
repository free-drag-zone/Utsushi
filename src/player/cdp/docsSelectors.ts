/**
 * Central registry of all Google Docs DOM selectors and menu-label regexes used
 * by CdpTransport / domScripts. Keeping these in one place makes Google Docs UI
 * changes a single-file update instead of a hunt through large script strings.
 *
 * Selector arrays are used with JSON.stringify inside generated scripts; scalar
 * selector strings are interpolated inside single-quoted JS string literals (they
 * intentionally never contain single quotes). Regexes are exported as complete
 * regex-literal source text so they can be interpolated verbatim into scripts.
 */

// ---------------------------------------------------------------------------
// Toolbar button / menu selector lists (ordered by preference)
// ---------------------------------------------------------------------------

/** Styles dropdown shown in the Docs toolbar. */
export const PARAGRAPH_STYLE_BUTTON_SELECTORS = [
  '#headingStyleSelect',
  '[aria-label*="スタイル"]',
  '[aria-label*="Styles"]',
];

/** Text color button in the Docs toolbar. */
export const TEXT_COLOR_BUTTON_SELECTORS = [
  '#textColorButton',
  '[aria-label*="テキストの色"]',
  '[aria-label*="Text color"]',
];

/** Table cell background color button (or fallback toolbar background button). */
export const CELL_BG_COLOR_BUTTON_SELECTORS = [
  '#tableBackgroundColorButton',
  '#backgroundColorButton',
  '[aria-label*="背景色"]',
  '[aria-label*="Background color"]',
];

/** Format menu entry in the Docs menu bar. */
export const FORMAT_MENU_BUTTON_SELECTORS = [
  '#docs-format-menu',
  '[role="menubar"] [aria-label*="表示形式"]',
  '[role="menubar"] [aria-label*="Format"]',
];

/** Text highlight color button in the Docs toolbar. */
export const HIGHLIGHT_COLOR_BUTTON_SELECTORS = [
  '#bgColorButton',
  '[aria-label*="ハイライトの色"]',
  '[aria-label*="Highlight color"]',
];

/** Font size combobox input in the Docs toolbar. */
export const FONT_SIZE_INPUT_SELECTORS = [
  '#fontSizeSelect input',
  '.docs-font-size-inc-dec-combobox input',
  'input[aria-label*="フォント サイズ"]',
  'input[aria-label*="Font size"]',
];

/** Insert link button in the Docs toolbar. */
export const INSERT_LINK_BUTTON_SELECTORS = [
  '#insertLinkButton',
  '[aria-label*="リンクを挿入"]',
  '[aria-label*="Insert link"]',
];

/** Add comment button in the Docs toolbar. */
export const ADD_COMMENT_BUTTON_SELECTORS = [
  '#insertCommentButton',
  '[aria-label*="コメントを追加"]',
  '[aria-label*="Add comment"]',
];

/** Overflow ("More") toolbar button shown in narrow windows. */
export const MORE_BUTTON_SELECTORS = [
  '#moreButton',
  '[aria-label*="その他"]',
  '[aria-label*="More"]',
];

/** Comment / reply input boxes in Google Docs. */
export const COMMENT_INPUT_SELECTORS = [
  'textarea.docos-input-textarea',
  '.docos-input-textarea',
  '.docos-anchoreddocoview textarea',
  '.docos-stream-view textarea',
  'textarea[aria-label*="コメント"]',
  'textarea[aria-label*="Comment"]',
  '[role="textbox"][aria-label*="コメント"]',
  '[role="textbox"][aria-label*="Comment"]',
];

/** URL input field inside the insert-link dialog / bubble. */
export const INSERT_LINK_INPUT_SELECTORS = [
  '.docs-link-insertlinkbubble-input',
  'input.docs-link-urlinput',
  '.docs-linkbubble-bubble input[type="text"]',
  'input[aria-label*="検索またはリンクを貼り付け"]',
  'input[aria-label*="Search or paste a link"]',
  'input[placeholder*="検索またはリンクを貼り付け"]',
  'input[placeholder*="Search or paste a link"]',
  '[role="dialog"] input[type="text"]',
];

/** Direct "No highlight" buttons in the highlight color popup. */
export const HIGHLIGHT_NONE_DIRECT_SELECTORS = [
  '.docs-material-colorpalette-none-button',
  '[aria-label="なし"]',
  '[aria-label="None"]',
];

/** Fallback popup buttons scanned for a localized "None"/"No highlight" label. */
export const HIGHLIGHT_NONE_POPUP_SELECTOR =
  '.goog-menu button, .goog-menu [role="menuitem"], .goog-menu [role="button"], .docs-colormenupopup button, .docs-colormenupopup [role="menuitem"], .docs-colormenupopup [role="button"], .docs-material-colorpalette-none-button, [role="menu"] [role="menuitem"]';

/** Swatch cells inside the Google Docs color palette popup. */
export const COLOR_PALETTE_CELL_SELECTOR =
  '.docs-material-colorpalette-cell, .goog-palette-cell, [role="gridcell"][data-color], [role="gridcell"] .docs-material-colorpalette-colorswatch';

/** Inner color swatch element inside a palette cell. */
export const COLOR_PALETTE_INNER_SWATCH_SELECTOR = '.docs-material-colorpalette-colorswatch';

/** Inline background-style element inside a palette cell. */
export const COLOR_PALETTE_BG_STYLE_SELECTOR = '[style*="background"]';

/** Insert-link confirmation button selector list. */
export const INSERT_LINK_APPLY_SELECTORS = [
  '.docs-link-insertlinkbubble button',
  '.docs-linkbubble-bubble button',
  '[role="dialog"] button',
  '[role="button"]',
];

/** Menu items considered when looking for the "Text" submenu. */
export const FORMAT_MENU_ITEM_SELECTOR =
  '.goog-menuitem, .goog-submenu, [role="menuitem"]';

/** Menu items considered when looking for a paragraph style. */
export const PARAGRAPH_STYLE_MENU_SELECTOR =
  '.goog-menuitem, .goog-submenu, [role="menuitem"], [role="option"]';

/** Menu items considered when looking for Strikethrough (submenu items only). */
export const STRIKE_MENU_ITEM_SELECTOR = '.goog-menuitem, [role="menuitem"]';

/** Menu item label element. */
export const MENU_ITEM_LABEL_SELECTOR = '.goog-menuitem-label';

/** Menu item content element (alternate label element). */
export const MENU_ITEM_CONTENT_SELECTOR = '.goog-menuitem-content';

/** Bold / italic / underline toolbar buttons used to read aria-pressed state. */
export const TOOLBAR_FORMAT_BUTTON_SELECTORS = {
  bold: '#boldButton',
  italic: '#italicButton',
  underline: '#underlineButton',
} as const;

// ---------------------------------------------------------------------------
// Menu bar, overflow toolbar, lists, picker, iframe and status selectors
// ---------------------------------------------------------------------------

/** Docs text-event target iframe that receives keyboard input. */
export const DOCS_IFRAME_SELECTOR = '.docs-texteventtarget-iframe';

/** Editable element inside the Docs input iframe. */
export const IFRAME_EDITABLE_SELECTOR = '[contenteditable="true"]';

/** Overflow ("More") button id. */
export const MORE_BUTTON_ID_SELECTOR = '#moreButton';

/** Overflow ("More") button aria-label (Japanese). */
export const MORE_BUTTON_JA_SELECTOR = '[aria-label*="その他"]';

/** Overflow ("More") button aria-label (English). */
export const MORE_BUTTON_EN_SELECTOR = '[aria-label*="More"]';

/** Insert menu button id. */
export const INSERT_MENU_ID_SELECTOR = '#docs-insert-menu';

/** Insert menu button aria-label (Japanese). */
export const INSERT_MENU_JA_SELECTOR = '[role="menubar"] [aria-label*="挿入"]';

/** Insert menu button aria-label (English). */
export const INSERT_MENU_EN_SELECTOR = '[role="menubar"] [aria-label*="Insert"]';

/** Bullet list toolbar button id. */
export const BULLET_LIST_BUTTON_SELECTOR = '#addBulletButton';

/** Numbered list toolbar button id. */
export const ORDERED_LIST_BUTTON_SELECTOR = '#addNumberedBulletButton';

/** Generic toolbar buttons with aria-label used as list button fallback. */
export const LIST_TOGGLE_CANDIDATE_SELECTOR =
  '[role="button"][aria-label], button[aria-label]';

/** Dimension picker root element for table size selection. */
export const DIMENSION_PICKER_SELECTOR = '.goog-dimension-picker';

/** Fallback grid inside a menu that may host the dimension picker. */
export const DIMENSION_PICKER_GRID_SELECTOR =
  '.goog-menu [role="grid"], [role="menu"] [role="grid"]';

/** Dimension picker mouse-catcher element. */
export const DIMENSION_PICKER_MOUSECATCHER_SELECTOR =
  '.goog-dimension-picker-mousecatcher';

/** Dimension picker unhighlighted cell area. */
export const DIMENSION_PICKER_UNHIGHLIGHTED_SELECTOR =
  '.goog-dimension-picker-unhighlighted';

/** Dimension picker highlighted cell area. */
export const DIMENSION_PICKER_HIGHLIGHTED_SELECTOR =
  '.goog-dimension-picker-highlighted';

/** Dimension picker status text (e.g. "3 x 2"). */
export const DIMENSION_PICKER_STATUS_SELECTOR = '.goog-dimension-picker-status';

/** Markers used to track pre-existing / active comment inputs. */
export const COMMENT_MARKER_SELECTOR =
  '[data-utsushi-preexisting], [data-utsushi-active-comment-input]';

/** Marker attribute for the comment input currently being driven. */
export const ACTIVE_COMMENT_INPUT_SELECTOR =
  '[data-utsushi-active-comment-input="1"]';

/** Comment card containers (combined selector used by the box finder). */
export const COMMENT_CARD_SELECTOR =
  '.docos-anchoreddocoview, .docos-input, .docos-docoview-root';

/** Individual comment card container selectors (closest() fallbacks). */
export const COMMENT_CARD_ANCHORED_SELECTOR = '.docos-anchoreddocoview';
export const COMMENT_CARD_INPUT_SELECTOR = '.docos-input';
export const COMMENT_CARD_DOCOVIEW_SELECTOR = '.docos-docoview-root';
export const DIALOG_SELECTOR = '[role="dialog"]';

/** Comment card containers (combined selector used by the retry click script). */
export const COMMENT_RETRY_CONTAINER_SELECTOR =
  '.docos-anchoreddocoview, .docos-input, .docos-docoview-root, [role="dialog"]';

/** Submit button selectors inside the active comment card. */
export const COMMENT_SUBMIT_SELECTORS = [
  '.docos-input-post',
  '.docos-input-buttons-post',
];

/** Generic button selector inside a comment card. */
export const COMMENT_BUTTON_SELECTOR = 'button, [role="button"]';

/** Enabled submit button selectors used by the fallback click script. */
export const COMMENT_RETRY_SUBMIT_SELECTOR =
  '.docos-input-post:not([aria-disabled="true"]):not([disabled])';
export const COMMENT_RETRY_SUBMIT_SECONDARY_SELECTOR =
  '.docos-input-buttons-post:not([aria-disabled="true"]):not([disabled])';

/** Docs toolbar mode switcher (Viewing / Suggesting / Editing). */
export const DOCS_MODE_SWITCHER_SELECTOR = '#docs-toolbar-mode-switcher';

// ---------------------------------------------------------------------------
// Menu-label / DOM-text regexes (complete JS regex literal source)
// ---------------------------------------------------------------------------

/** Paragraph style labels. */
export const PARAGRAPH_STYLE_NORMAL_REGEX =
  String.raw`/^(?:標準テキスト|Normal\s*text)(?:\s|[▸►▶]|$)/i`;
export const PARAGRAPH_STYLE_SUBTITLE_REGEX =
  String.raw`/サブタイトル|Subtitle/i`;
export const PARAGRAPH_STYLE_SUBTITLE_EXCLUDE_REGEX =
  String.raw`/を適用|に合わせて更新|Apply|Update/i`;
export const PARAGRAPH_STYLE_TITLE_REGEX = String.raw`/タイトル/`;
export const PARAGRAPH_STYLE_TITLE_EXCLUDE_REGEX =
  String.raw`/サブタイトル|を適用|に合わせて更新/`;
export const PARAGRAPH_STYLE_TITLE_EN_REGEX = String.raw`/^Title\b/i`;
export const PARAGRAPH_STYLE_TITLE_EN_EXCLUDE_REGEX =
  String.raw`/Subtitle|Apply|Update/i`;
export const PARAGRAPH_STYLE_HEADING_KEY_REGEX = String.raw`/^heading(\d)$/`;

/**
 * Heading style regex construction pieces. Inside the generated script these are
 * embedded in single-quoted JS strings passed to `new RegExp(...)`, so the
 * whitespace classes need doubled backslashes.
 */
export const HEADING_STYLE_PATTERN_PREFIX = String.raw`^(?:見出し\\s*`;
export const HEADING_STYLE_PATTERN_MIDDLE = String.raw`|Heading\\s*`;
export const HEADING_STYLE_PATTERN_SUFFIX = String.raw`)(?:\\s|[▸►▶]|$)`;

/** Color palette parsing regexes. */
export const COLOR_PALETTE_RGB_REGEX =
  String.raw`/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i`;
export const COLOR_PALETTE_HEX_REGEX = String.raw`/^[0-9a-f]{6}$/i`;

/** Shared text-normalisation regexes for menu item labels. */
export const WHITESPACE_RUN_REGEX = String.raw`/\s+/g`;
export const TRAILING_ARROWS_REGEX = String.raw`/[▸►▶>]+$/g`;
export const SHORTCUT_HINT_REGEX = String.raw`/\s*[\(（][A-Za-z][\)）]\s*$/g`;

/** Menu label matches. */
export const MENU_TEXT_REGEX = String.raw`/^Text$/i`;
export const STRIKETHROUGH_REGEX = String.raw`/取り消し線|打ち消し線|Strikethrough/i`;
export const HIGHLIGHT_NONE_LABEL_REGEX =
  String.raw`/^(なし|None|透明|Transparent|ハイライトなし|No highlight)$/i`;
export const LIST_TOGGLE_SKIP_LABEL_REGEX =
  String.raw`/メニュー|menu|オプション|options|チェックリスト|Checklist/i`;
export const BULLET_LIST_LABEL_REGEX = String.raw`/箇条書き|Bulleted list/i`;
export const ORDERED_LIST_LABEL_REGEX =
  String.raw`/番号付きリスト|Numbered list/i`;
export const INSERT_LINK_APPLY_REGEX = String.raw`/^(適用|Apply)$/i`;
export const COMMENT_SUBMIT_LABEL_REGEX = String.raw`/^(コメント|Comment)$/i`;
export const INSERT_TABLE_SKIP_REGEX =
  String.raw`/目次|contents|プロパティ|properties|テンプレート|template|ページ/i`;
export const INSERT_TABLE_JA_REGEX = String.raw`/^表(?:\s|[\(（▸►▶>]|$)/`;
export const INSERT_TABLE_EN_EXACT_REGEX = String.raw`/^Table$/i`;
export const INSERT_TABLE_EN_REGEX = String.raw`/^Table(?:\s|[\(▸►▶>]|$)/i`;

/** Dimension picker status label, e.g. "3 x 2" or "3×2". */
export const DIMENSION_PICKER_STATUS_REGEX =
  String.raw`/(\d+)\s*[x×]\s*(\d+)/i`;

/** Docs page status checks. */
export const DOCS_PATHNAME_REGEX =
  String.raw`/\/document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/`;
export const DOCS_SUGGESTING_REGEX = String.raw`/提案|Suggesting/i`;
export const DOCS_VIEWING_REGEX = String.raw`/閲覧|Viewing/i`;
