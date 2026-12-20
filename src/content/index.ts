/**
 * Content script (built as standalone IIFE) injected into Google Docs pages.
 * Detects real user mouse clicks during playback so the Service Worker can auto-pause safely.
 */
(() => {
  let lastNotified = 0;

  window.addEventListener(
    'mousedown',
    (ev) => {
      if (!ev.isTrusted) return;
      const now = Date.now();
      if (now - lastNotified < 250) return;
      lastNotified = now;
      try {
        chrome.runtime.sendMessage({ type: 'utsushi:user_mousedown' }).catch(() => {
          // Service worker may be asleep when idle; safe to ignore
        });
      } catch {
        // Extension context invalidated
      }
    },
    true,
  );
})();
