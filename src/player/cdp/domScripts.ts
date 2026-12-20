import type { ListType } from '../../planner/schema';
import {
  ACTIVE_COMMENT_INPUT_SELECTOR,
  BULLET_LIST_BUTTON_SELECTOR,
  BULLET_LIST_LABEL_REGEX,
  COLOR_PALETTE_BG_STYLE_SELECTOR,
  COLOR_PALETTE_CELL_SELECTOR,
  COLOR_PALETTE_HEX_REGEX,
  COLOR_PALETTE_INNER_SWATCH_SELECTOR,
  COLOR_PALETTE_RGB_REGEX,
  COMMENT_BUTTON_SELECTOR,
  COMMENT_CARD_ANCHORED_SELECTOR,
  COMMENT_CARD_DOCOVIEW_SELECTOR,
  COMMENT_CARD_INPUT_SELECTOR,
  COMMENT_CARD_SELECTOR,
  COMMENT_INPUT_SELECTORS,
  COMMENT_MARKER_SELECTOR,
  COMMENT_RETRY_CONTAINER_SELECTOR,
  COMMENT_RETRY_SUBMIT_SECONDARY_SELECTOR,
  COMMENT_RETRY_SUBMIT_SELECTOR,
  COMMENT_SUBMIT_LABEL_REGEX,
  COMMENT_SUBMIT_SELECTORS,
  DIALOG_SELECTOR,
  DIMENSION_PICKER_GRID_SELECTOR,
  DIMENSION_PICKER_HIGHLIGHTED_SELECTOR,
  DIMENSION_PICKER_MOUSECATCHER_SELECTOR,
  DIMENSION_PICKER_SELECTOR,
  DIMENSION_PICKER_STATUS_REGEX,
  DIMENSION_PICKER_STATUS_SELECTOR,
  DIMENSION_PICKER_UNHIGHLIGHTED_SELECTOR,
  DOCS_IFRAME_SELECTOR,
  DOCS_MODE_SWITCHER_SELECTOR,
  DOCS_PATHNAME_REGEX,
  DOCS_SUGGESTING_REGEX,
  DOCS_VIEWING_REGEX,
  FONT_SIZE_INPUT_SELECTORS,
  FORMAT_MENU_ITEM_SELECTOR,
  HEADING_STYLE_PATTERN_MIDDLE,
  HEADING_STYLE_PATTERN_PREFIX,
  HEADING_STYLE_PATTERN_SUFFIX,
  HIGHLIGHT_NONE_DIRECT_SELECTORS,
  HIGHLIGHT_NONE_LABEL_REGEX,
  HIGHLIGHT_NONE_POPUP_SELECTOR,
  IFRAME_EDITABLE_SELECTOR,
  INSERT_LINK_APPLY_REGEX,
  INSERT_LINK_APPLY_SELECTORS,
  INSERT_LINK_INPUT_SELECTORS,
  INSERT_MENU_EN_SELECTOR,
  INSERT_MENU_ID_SELECTOR,
  INSERT_MENU_JA_SELECTOR,
  INSERT_TABLE_EN_EXACT_REGEX,
  INSERT_TABLE_EN_REGEX,
  INSERT_TABLE_JA_REGEX,
  INSERT_TABLE_SKIP_REGEX,
  LIST_TOGGLE_CANDIDATE_SELECTOR,
  LIST_TOGGLE_SKIP_LABEL_REGEX,
  MENU_ITEM_CONTENT_SELECTOR,
  MENU_ITEM_LABEL_SELECTOR,
  MENU_TEXT_REGEX,
  MORE_BUTTON_EN_SELECTOR,
  MORE_BUTTON_ID_SELECTOR,
  MORE_BUTTON_JA_SELECTOR,
  ORDERED_LIST_BUTTON_SELECTOR,
  ORDERED_LIST_LABEL_REGEX,
  PARAGRAPH_STYLE_HEADING_KEY_REGEX,
  PARAGRAPH_STYLE_MENU_SELECTOR,
  PARAGRAPH_STYLE_NORMAL_REGEX,
  PARAGRAPH_STYLE_SUBTITLE_EXCLUDE_REGEX,
  PARAGRAPH_STYLE_SUBTITLE_REGEX,
  PARAGRAPH_STYLE_TITLE_EN_EXCLUDE_REGEX,
  PARAGRAPH_STYLE_TITLE_EN_REGEX,
  PARAGRAPH_STYLE_TITLE_EXCLUDE_REGEX,
  PARAGRAPH_STYLE_TITLE_REGEX,
  SHORTCUT_HINT_REGEX,
  STRIKETHROUGH_REGEX,
  STRIKE_MENU_ITEM_SELECTOR,
  TRAILING_ARROWS_REGEX,
  WHITESPACE_RUN_REGEX,
} from './docsSelectors';

/** Inline JS array literal formatted like the original multiline arrays. */
function multilineSelectorArray(selectors: readonly string[]): string {
  return `[
          ${selectors.map((s) => `'${s}',`).join('\n          ')}
        ]`;
}

/** Inline JS array literal formatted like the original compact arrays. */
function compactSelectorArray(selectors: readonly string[]): string {
  return `[${selectors.map((s) => `'${s}'`).join(', ')}]`;
}

export function isMacPlatformScript(): string {
  return `Boolean(/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || ''))`;
}

export function focusDocsIframeScript(): string {
  return `(() => {
    const iframe = document.querySelector('${DOCS_IFRAME_SELECTOR}');
    if (iframe && iframe.contentWindow && iframe.contentDocument) {
      const target = iframe.contentDocument.querySelector('${IFRAME_EDITABLE_SELECTOR}') || iframe.contentDocument.body;
      iframe.contentWindow.focus();
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
      return 'iframe_focused';
    }
    return 'no_iframe';
  })()`;
}

export function paragraphStyleMenuItemScript(style: string): string {
  return `(() => {
    const target = ${JSON.stringify(style)};
    const candidates = Array.from(
      document.querySelectorAll('${PARAGRAPH_STYLE_MENU_SELECTOR}'),
    );
    const matchesStyle = (txt) => {
      if (target === 'normal') {
        return ${PARAGRAPH_STYLE_NORMAL_REGEX}.test(txt);
      }
      if (target === 'subtitle') {
        return ${PARAGRAPH_STYLE_SUBTITLE_REGEX}.test(txt) && !${PARAGRAPH_STYLE_SUBTITLE_EXCLUDE_REGEX}.test(txt);
      }
      if (target === 'title') {
        return (
          (${PARAGRAPH_STYLE_TITLE_REGEX}.test(txt) && !${PARAGRAPH_STYLE_TITLE_EXCLUDE_REGEX}.test(txt)) ||
          (${PARAGRAPH_STYLE_TITLE_EN_REGEX}.test(txt) && !${PARAGRAPH_STYLE_TITLE_EN_EXCLUDE_REGEX}.test(txt))
        );
      }
      const m = target.match(${PARAGRAPH_STYLE_HEADING_KEY_REGEX});
      if (m) {
        const n = m[1];
        return new RegExp('${HEADING_STYLE_PATTERN_PREFIX}' + n + '${HEADING_STYLE_PATTERN_MIDDLE}' + n + '${HEADING_STYLE_PATTERN_SUFFIX}', 'i').test(txt);
      }
      return false;
    };

    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 12) continue;
      const styleObj = getComputedStyle(el);
      if (styleObj.display === 'none' || styleObj.visibility === 'hidden') continue;
      const labelEl = el.querySelector('${MENU_ITEM_LABEL_SELECTOR}') || el;
      const txt = (labelEl.textContent || el.textContent || '').replace(${WHITESPACE_RUN_REGEX}, ' ').trim();
      if (!txt) continue;
      if (matchesStyle(txt)) {
        return { x: r.left + Math.min(r.width * 0.4, 80), y: r.top + r.height / 2 };
      }
    }
    return null;
  })()`;
}

export function colorPaletteSwatchScript(
  targetR: number,
  targetG: number,
  targetB: number,
): string {
  return `(() => {
    const tr = ${Number.isFinite(targetR) ? targetR : 0};
    const tg = ${Number.isFinite(targetG) ? targetG : 0};
    const tb = ${Number.isFinite(targetB) ? targetB : 0};

    const parseRgb = (str) => {
      if (!str || str === 'transparent') return null;
      const m = str.match(${COLOR_PALETTE_RGB_REGEX});
      if (!m) return null;
      if (m[4] !== undefined && Number(m[4]) < 0.5) return null;
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    };

    const parseHex = (hex) => {
      if (!hex) return null;
      const h = hex.trim().replace(/^#/, '');
      if (!${COLOR_PALETTE_HEX_REGEX}.test(h)) return null;
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
      ];
    };

    const cells = Array.from(
      document.querySelectorAll(
        '${COLOR_PALETTE_CELL_SELECTOR}',
      ),
    );

    let best = null;
    for (const el of cells) {
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10 || r.width > 40 || r.height > 40) continue;
      if (Math.abs(r.width - r.height) > 10) continue;
      if (r.top < 0 || r.left < 0) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;

      const inner =
        el.querySelector('${COLOR_PALETTE_INNER_SWATCH_SELECTOR}') ||
        el.querySelector('${COLOR_PALETTE_BG_STYLE_SELECTOR}') ||
        el;
      const rgb =
        parseHex(el.getAttribute('data-color')) ||
        parseHex(inner.getAttribute && inner.getAttribute('data-color')) ||
        parseRgb(getComputedStyle(inner).backgroundColor) ||
        parseRgb(cs.backgroundColor);
      if (!rgb) continue;

      const dist = Math.hypot(rgb[0] - tr, rgb[1] - tg, rgb[2] - tb);
      if (!best || dist < best.dist) {
        best = { x: r.left + r.width / 2, y: r.top + r.height / 2, dist };
      }
    }
    return best;
  })()`;
}

export function findVisibleToolbarButtonScript(selectors: readonly string[]): string {
  return `(() => {
    const selectors = ${JSON.stringify(selectors)};
    const vw = window.innerWidth || 99999;
    const vh = window.innerHeight || 99999;
    for (const sel of selectors) {
      const els = Array.from(document.querySelectorAll(sel));
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) {
          continue;
        }
        if (el.getAttribute('aria-hidden') === 'true') continue;
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    }
    return null;
  })()`;
}

export function overflowToolbarButtonScript(): string {
  return `(() => {
    const btn =
      document.querySelector('${MORE_BUTTON_ID_SELECTOR}') ||
      document.querySelector('${MORE_BUTTON_JA_SELECTOR}') ||
      document.querySelector('${MORE_BUTTON_EN_SELECTOR}');
    if (!btn) return null;
    if (btn.getAttribute('aria-pressed') !== 'true' && btn.getAttribute('aria-expanded') !== 'true') {
      return null;
    }
    const r = btn.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`;
}

export function formatMenuTextItemScript(): string {
  return `(() => {
    const candidates = Array.from(
      document.querySelectorAll('${FORMAT_MENU_ITEM_SELECTOR}'),
    );
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 12) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
      const labelEl = el.querySelector('${MENU_ITEM_LABEL_SELECTOR}') || el.querySelector('${MENU_ITEM_CONTENT_SELECTOR}') || el;
      const txt = (labelEl.textContent || el.getAttribute('aria-label') || '').replace(${WHITESPACE_RUN_REGEX}, ' ').trim();
      const cleaned = txt.replace(${TRAILING_ARROWS_REGEX}, '').replace(${SHORTCUT_HINT_REGEX}, '').trim();
      if (cleaned === 'テキスト' || ${MENU_TEXT_REGEX}.test(cleaned)) {
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    }
    return null;
  })()`;
}

export function strikethroughMenuItemScript(): string {
  return `(() => {
    const candidates = Array.from(
      document.querySelectorAll('${STRIKE_MENU_ITEM_SELECTOR}'),
    );
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 12) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
      const labelEl = el.querySelector('${MENU_ITEM_LABEL_SELECTOR}') || el.querySelector('${MENU_ITEM_CONTENT_SELECTOR}') || el;
      const txt = (labelEl.textContent || el.getAttribute('aria-label') || '').replace(${WHITESPACE_RUN_REGEX}, ' ').trim();
      if (${STRIKETHROUGH_REGEX}.test(txt)) {
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    }
    return null;
  })()`;
}

export function toolbarFormatPressedScript(selector: string): string {
  return `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const pressed = el.getAttribute('aria-pressed');
    if (pressed === 'true') return true;
    if (pressed === 'false') return false;
    return null;
  })()`;
}

export function highlightNoneButtonScript(): string {
  return `(() => {
    const directSelectors = ${multilineSelectorArray(HIGHLIGHT_NONE_DIRECT_SELECTORS)};
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.top < 0 || r.left < 0) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) {
        return null;
      }
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };

    for (const sel of directSelectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const pos = isVisible(el);
        if (pos) return pos;
      }
    }

    const popupButtons = Array.from(
      document.querySelectorAll(
        '${HIGHLIGHT_NONE_POPUP_SELECTOR}',
      ),
    );
    for (const el of popupButtons) {
      const pos = isVisible(el);
      if (!pos) continue;
      const txt = (el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
      if (${HIGHLIGHT_NONE_LABEL_REGEX}.test(txt)) {
        return pos;
      }
    }
    return null;
  })()`;
}

export function fontSizeInputFocusScript(): string {
  return `(() => {
    const selectors = ${multilineSelectorArray(FONT_SIZE_INPUT_SELECTORS)};
    for (const sel of selectors) {
      for (const inp of Array.from(document.querySelectorAll(sel))) {
        if (!(inp instanceof HTMLInputElement)) continue;
        const r = inp.getBoundingClientRect();
        const cs = getComputedStyle(inp);
        if (r.width <= 0 || r.height <= 0 || cs.display === 'none' || cs.visibility === 'hidden') {
          continue;
        }
        inp.focus();
        inp.select();
        return { ok: document.activeElement === inp };
      }
    }
    return { ok: false };
  })()`;
}

export function listToggleButtonScript(listType: ListType): string {
  return `(() => {
    const isBullet = ${listType === 'bullet' ? 'true' : 'false'};
    const vw = window.innerWidth || 99999;
    const vh = window.innerHeight || 99999;
    const preferredIds = isBullet
      ? ['${BULLET_LIST_BUTTON_SELECTOR}']
      : ['${ORDERED_LIST_BUTTON_SELECTOR}'];
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      if (r.left < 0 || r.top < 0 || r.right > vw || r.bottom > vh) return null;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) return null;
      if (el.getAttribute('aria-hidden') === 'true') return null;
      return {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        pressed: el.getAttribute('aria-pressed') === 'true',
      };
    };

    for (const id of preferredIds) {
      const el = document.querySelector(id);
      if (el) {
        const res = isVisible(el);
        if (res) return res;
      }
    }

    const candidates = Array.from(document.querySelectorAll('${LIST_TOGGLE_CANDIDATE_SELECTOR}'));
    for (const el of candidates) {
      const label = (el.getAttribute('aria-label') || '').trim();
      if (!label) continue;
      if (${LIST_TOGGLE_SKIP_LABEL_REGEX}.test(label)) continue;
      const matched = isBullet
        ? ${BULLET_LIST_LABEL_REGEX}.test(label)
        : ${ORDERED_LIST_LABEL_REGEX}.test(label);
      if (!matched) continue;
      const res = isVisible(el);
      if (res) return res;
    }
    return null;
  })()`;
}

export function insertLinkInputLookupScript(): string {
  return `(() => {
    const selectors = ${JSON.stringify(INSERT_LINK_INPUT_SELECTORS)};
    for (const sel of selectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const r = el.getBoundingClientRect();
        if (r.width <= 40 || r.height <= 12) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
    }
    return null;
  })()`;
}

export function insertLinkInputFocusScript(): string {
  return `(() => {
    const selectors = ${JSON.stringify(INSERT_LINK_INPUT_SELECTORS)};
    for (const sel of selectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        if (!(el instanceof HTMLInputElement)) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 40 || r.height <= 12) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
        el.focus();
        el.select();
        return { ok: document.activeElement === el };
      }
    }
    return { ok: false };
  })()`;
}

export function insertLinkApplyButtonScript(): string {
  return `(() => {
    const selectors = ${multilineSelectorArray(INSERT_LINK_APPLY_SELECTORS)};
    for (const sel of selectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
        if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') continue;
        const txt = (el.textContent || el.getAttribute('aria-label') || '').trim();
        if (${INSERT_LINK_APPLY_REGEX}.test(txt)) {
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
      }
    }
    return null;
  })()`;
}

export function commentCleanupMarkersScript(): string {
  return `(() => {
    for (const el of document.querySelectorAll('${COMMENT_MARKER_SELECTOR}')) {
      el.removeAttribute('data-utsushi-preexisting');
      el.removeAttribute('data-utsushi-active-comment-input');
    }
  })()`;
}

export function commentTagPreexistingScript(): string {
  return `(() => {
    const selectors = ${JSON.stringify(COMMENT_INPUT_SELECTORS)};
    for (const el of document.querySelectorAll('${COMMENT_MARKER_SELECTOR}')) {
      el.removeAttribute('data-utsushi-preexisting');
      el.removeAttribute('data-utsushi-active-comment-input');
    }
    for (const sel of selectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        const r = el.getBoundingClientRect();
        if (r.width <= 20 || r.height <= 12) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
        el.setAttribute('data-utsushi-preexisting', '1');
      }
    }
  })()`;
}

export function commentBoxScript(): string {
  return `(() => {
    const selectors = ${JSON.stringify(COMMENT_INPUT_SELECTORS)};
    const isUsable = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 20 || r.height <= 12) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) return false;
      return true;
    };
    const matchesAny = (el) => selectors.some((sel) => {
      try { return el.matches(sel); } catch { return false; }
    });
    const selectAndMeasure = (el) => {
      el.setAttribute('data-utsushi-active-comment-input', '1');
      const card = el.closest('${COMMENT_CARD_SELECTOR}') || el;
      if (typeof card.scrollIntoView === 'function') {
        card.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth || 99999;
      const vh = window.innerHeight || 99999;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const active = document.activeElement;
      return {
        x,
        y,
        inViewport: x >= 1 && y >= 1 && x <= vw - 1 && y <= vh - 1,
        alreadyFocused: active === el || (active !== null && el.contains(active)),
      };
    };

    // 1. Prefer document.activeElement if Google Docs auto-focused the brand-new comment input
    const active = document.activeElement;
    if (active && active !== document.body && matchesAny(active) && isUsable(active) && !active.hasAttribute('data-utsushi-preexisting')) {
      return selectAndMeasure(active);
    }

    // 2. Otherwise pick the newest (last in DOM) visible comment input NOT present before click
    const fresh = [];
    for (const sel of selectors) {
      for (const el of Array.from(document.querySelectorAll(sel))) {
        if (el.hasAttribute('data-utsushi-preexisting')) continue;
        if (!isUsable(el)) continue;
        if (!fresh.includes(el)) fresh.push(el);
      }
    }
    if (fresh.length > 0) {
      return selectAndMeasure(fresh[fresh.length - 1]);
    }

    // 3. Fallback: if Docs reused an existing DOM node, only accept it if it is currently focused & empty
    if (active && active !== document.body && matchesAny(active) && isUsable(active)) {
      const val = 'value' in active ? String(active.value || '') : (active.textContent || '');
      if (val.trim().length === 0) {
        return selectAndMeasure(active);
      }
    }
    return null;
  })()`;
}

export function commentInputFocusScript(): string {
  return `(() => {
    const el = document.querySelector('${ACTIVE_COMMENT_INPUT_SELECTOR}');
    if (!el) return { ok: false };
    if (typeof el.focus === 'function') el.focus();
    const active = document.activeElement;
    return { ok: active === el || (active !== null && el.contains(active)) };
  })()`;
}

export function commentDraftClosedScript(): string {
  return `(() => {
    const el = document.querySelector('${ACTIVE_COMMENT_INPUT_SELECTOR}');
    if (!el || !el.isConnected) return true;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return true;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) {
      return true;
    }
    const val = 'value' in el ? String(el.value || '') : (el.textContent || '');
    return val.trim().length === 0;
  })()`;
}

export function commentSubmitButtonScript(): string {
  return `(() => {
    const inputEl = document.querySelector('${ACTIVE_COMMENT_INPUT_SELECTOR}');
    if (!inputEl) return null;
    const container =
      inputEl.closest('${COMMENT_CARD_ANCHORED_SELECTOR}') ||
      inputEl.closest('${COMMENT_CARD_INPUT_SELECTOR}') ||
      inputEl.closest('${COMMENT_CARD_DOCOVIEW_SELECTOR}') ||
      inputEl.closest('${DIALOG_SELECTOR}') ||
      inputEl.parentElement;
    if (!container) return null;

    const isEnabledSubmit = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) {
        return false;
      }
      if (el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true') {
        return false;
      }
      const cls = typeof el.className === 'string' ? el.className : '';
      if (/disabled/i.test(cls)) return false;
      return true;
    };

    let btn = null;
    for (const sel of ${compactSelectorArray(COMMENT_SUBMIT_SELECTORS)}) {
      for (const el of Array.from(container.querySelectorAll(sel))) {
        if (isEnabledSubmit(el)) {
          btn = el;
          break;
        }
      }
      if (btn) break;
    }
    if (!btn) {
      for (const el of Array.from(container.querySelectorAll('${COMMENT_BUTTON_SELECTOR}'))) {
        if (!isEnabledSubmit(el)) continue;
        const txt = (el.textContent || el.getAttribute('aria-label') || '').trim();
        if (${COMMENT_SUBMIT_LABEL_REGEX}.test(txt)) {
          btn = el;
          break;
        }
      }
    }
    if (!btn) return null;

    if (typeof btn.scrollIntoView === 'function') {
      btn.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
    const r = btn.getBoundingClientRect();
    const vw = window.innerWidth || 99999;
    const vh = window.innerHeight || 99999;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    return { x, y, inViewport: x >= 1 && y >= 1 && x <= vw - 1 && y <= vh - 1 };
  })()`;
}

export function commentRetryClickScript(): string {
  return `(() => {
    const inputEl = document.querySelector('${ACTIVE_COMMENT_INPUT_SELECTOR}');
    if (!inputEl) return false;
    const container =
      inputEl.closest('${COMMENT_RETRY_CONTAINER_SELECTOR}') ||
      inputEl.parentElement;
    if (!container) return false;
    const btn =
      container.querySelector('${COMMENT_RETRY_SUBMIT_SELECTOR}') ||
      container.querySelector('${COMMENT_RETRY_SUBMIT_SECONDARY_SELECTOR}') ||
      Array.from(container.querySelectorAll('${COMMENT_BUTTON_SELECTOR}')).find((el) =>
        ${COMMENT_SUBMIT_LABEL_REGEX}.test((el.textContent || el.getAttribute('aria-label') || '').trim()),
      );
    if (btn && typeof btn.click === 'function') {
      btn.click();
      return true;
    }
    return false;
  })()`;
}

export function dimensionPickerInfoScript(): string {
  return `(() => {
    const pickers = [
      ...Array.from(document.querySelectorAll('${DIMENSION_PICKER_SELECTOR}')),
      ...Array.from(document.querySelectorAll('${DIMENSION_PICKER_GRID_SELECTOR}')),
    ];
    const picker = pickers.find((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 20 && r.height > 20 && cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    if (!picker) return null;

    const catcher =
      picker.querySelector('${DIMENSION_PICKER_MOUSECATCHER_SELECTOR}') ||
      picker.querySelector('${DIMENSION_PICKER_UNHIGHLIGHTED_SELECTOR}') ||
      picker;
    const cr = catcher.getBoundingClientRect();
    if (cr.width <= 0 || cr.height <= 0) return null;

    const hi = picker.querySelector('${DIMENSION_PICKER_HIGHLIGHTED_SELECTOR}');
    const hr = hi ? hi.getBoundingClientRect() : null;
    const statusEl = picker.querySelector('${DIMENSION_PICKER_STATUS_SELECTOR}');
    const statusText = statusEl ? (statusEl.textContent || '').trim() : '';
    const m = statusText.match(${DIMENSION_PICKER_STATUS_REGEX});
    const curCols = m ? Number(m[1]) : null;
    const curRows = m ? Number(m[2]) : null;

    let pitchX = 18;
    let pitchY = 18;
    if (hr && hr.width > 8 && curCols && curCols >= 1) {
      pitchX = hr.width / curCols;
    } else if (hr && hr.width >= 10 && hr.width <= 36) {
      pitchX = hr.width;
    }
    if (hr && hr.height > 8 && curRows && curRows >= 1) {
      pitchY = hr.height / curRows;
    } else if (hr && hr.height >= 10 && hr.height <= 36) {
      pitchY = hr.height;
    }

    return {
      left: cr.left,
      top: cr.top,
      pitchX,
      pitchY,
      curCols,
      curRows,
    };
  })()`;
}

export function insertMenuButtonScript(): string {
  return `(() => {
    const btn =
      document.querySelector('${INSERT_MENU_ID_SELECTOR}') ||
      document.querySelector('${INSERT_MENU_JA_SELECTOR}') ||
      document.querySelector('${INSERT_MENU_EN_SELECTOR}');
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`;
}

export function insertTableMenuItemScript(): string {
  return `(() => {
    const candidates = Array.from(
      document.querySelectorAll('${FORMAT_MENU_ITEM_SELECTOR}'),
    );
    const sampleLabels = [];
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 12) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.5) continue;
      const labelEl =
        el.querySelector('${MENU_ITEM_LABEL_SELECTOR}') ||
        el.querySelector('${MENU_ITEM_CONTENT_SELECTOR}') ||
        el;
      const rawTxt = (labelEl.textContent || el.getAttribute('aria-label') || '').replace(${WHITESPACE_RUN_REGEX}, ' ').trim();
      if (!rawTxt) continue;
      if (sampleLabels.length < 12) sampleLabels.push(rawTxt);
      // Strip trailing arrow symbols and shortcut hints like "(T)" / "（T）"
      const cleaned = rawTxt
        .replace(${TRAILING_ARROWS_REGEX}, '')
        .replace(${SHORTCUT_HINT_REGEX}, '')
        .trim();
      if (${INSERT_TABLE_SKIP_REGEX}.test(cleaned)) continue;
      if (
        cleaned === '表' ||
        ${INSERT_TABLE_JA_REGEX}.test(rawTxt) ||
        ${INSERT_TABLE_EN_EXACT_REGEX}.test(cleaned) ||
        ${INSERT_TABLE_EN_REGEX}.test(rawTxt)
      ) {
        return { pos: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, sampleLabels };
      }
    }
    return { pos: null, sampleLabels };
  })()`;
}

export function copyImageToClipboardScript(dataUrl: string): string {
  return `(async () => {
    try {
      const dataUrl = ${JSON.stringify(dataUrl)};
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) {
        return { ok: false, error: '不正な data URL です' };
      }
      const base64 = dataUrl.slice(commaIdx + 1);
      const binStr = atob(base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'image/png' });
      window.focus();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  })()`;
}

export function docsPageStatusScript(): string {
  return `(() => {
    const m = location.pathname.match(${DOCS_PATHNAME_REGEX});
    const docId = m ? m[1] : null;
    const hasTextEventTarget = Boolean(document.querySelector('${DOCS_IFRAME_SELECTOR}'));
    const modeButton = document.querySelector('${DOCS_MODE_SWITCHER_SELECTOR}');
    const modeText = (modeButton && modeButton.textContent || '').trim();
    const isSuggestingHint = ${DOCS_SUGGESTING_REGEX}.test(modeText);
    const isReadOnlyHint = ${DOCS_VIEWING_REGEX}.test(modeText) || !hasTextEventTarget;
    return { docId, hasTextEventTarget, isReadOnlyHint, isSuggestingHint };
  })()`;
}
