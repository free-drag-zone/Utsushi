import type { TextAlign } from '../../planner/schema';

/** CDP modifier bitmask values. */
export const MODIFIER_ALT = 1;
export const MODIFIER_CTRL = 2;
export const MODIFIER_META = 4;
export const MODIFIER_SHIFT = 8;

/** Key descriptor used by sendChar to synthesize dispatchKeyEvent calls. */
export interface KeyDescriptor {
  key: string;
  code: string;
  windowsVirtualKeyCode: number;
  modifiers: number;
}

/** Physical key identity used for rawKeyDown/keyUp pairs. */
export interface KeySpec {
  key: string;
  code: string;
  vk: number;
}

export function describeAsciiChar(ch: string): KeyDescriptor {
  if (ch === ' ') {
    return { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, modifiers: 0 };
  }
  const codePoint = ch.charCodeAt(0);
  if (codePoint >= 0x61 && codePoint <= 0x7a) {
    // a-z
    const upper = ch.toUpperCase();
    return {
      key: ch,
      code: `Key${upper}`,
      windowsVirtualKeyCode: upper.charCodeAt(0),
      modifiers: 0,
    };
  }
  if (codePoint >= 0x41 && codePoint <= 0x5a) {
    // A-Z (Shift = 8)
    return {
      key: ch,
      code: `Key${ch}`,
      windowsVirtualKeyCode: codePoint,
      modifiers: MODIFIER_SHIFT,
    };
  }
  if (codePoint >= 0x30 && codePoint <= 0x39) {
    // 0-9
    return {
      key: ch,
      code: `Digit${ch}`,
      windowsVirtualKeyCode: codePoint,
      modifiers: 0,
    };
  }
  // Symbols: rely primarily on `text` in char event; provide Shift hint for common shifted symbols
  const shifted = '~!@#$%^&*()_+{}|:"<>?'.includes(ch) ? MODIFIER_SHIFT : 0;
  return {
    key: ch,
    code: '',
    windowsVirtualKeyCode: 0,
    modifiers: shifted,
  };
}

/** Common navigation / editing keys. */
export const KEY_SPECS = {
  escape: { key: 'Escape', code: 'Escape', vk: 27 },
  tab: { key: 'Tab', code: 'Tab', vk: 9 },
  backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
  enter: { key: 'Enter', code: 'Enter', vk: 13 },
  arrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
  arrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  arrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
  home: { key: 'Home', code: 'Home', vk: 36 },
  end: { key: 'End', code: 'End', vk: 35 },
  undo: { key: 'z', code: 'KeyZ', vk: 90 },
  bold: { key: 'b', code: 'KeyB', vk: 66 },
  italic: { key: 'i', code: 'KeyI', vk: 73 },
  underline: { key: 'u', code: 'KeyU', vk: 85 },
  insertLink: { key: 'k', code: 'KeyK', vk: 75 },
} as const satisfies Record<string, KeySpec>;

/** Paragraph alignment shortcuts (Ctrl/Cmd+Shift+letter). */
export const TEXT_ALIGN_KEY_SPECS: Record<TextAlign, KeySpec> = {
  left: { key: 'l', code: 'KeyL', vk: 76 },
  center: { key: 'e', code: 'KeyE', vk: 69 },
  right: { key: 'r', code: 'KeyR', vk: 82 },
  justify: { key: 'j', code: 'KeyJ', vk: 74 },
};

/** Builds the key spec for a top-row digit (also used for Docs style/list shortcuts). */
export function digitKeySpec(digit: number): KeySpec {
  return { key: String(digit), code: `Digit${digit}`, vk: 48 + digit };
}
