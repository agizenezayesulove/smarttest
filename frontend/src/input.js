// Universal input for every device: mouse, pen, touch screen computer and
// smartphone. Modern browsers already turn a tap into a click, but some
// mobile webviews do not. This adapter translates a tap into a click only
// when the browser fails to send one, so no action is ever run twice.

const TAPPABLE = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "label",
  "[role='button']:not([disabled])",
  "[data-tap]"
].join(",");

let installed = false;

export function installUniversalInput() {
  if (installed || typeof document === "undefined") return;
  installed = true;

  // CSS uses this class to give fingers bigger buttons and visible feedback.
  const markTouch = () => document.documentElement.classList.add("touch-capable");
  document.addEventListener("touchstart", markTouch, { passive: true, once: true });
  if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) markTouch();

  let startX = 0;
  let startY = 0;
  let scrolling = false;
  let pending = null;

  document.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    startX = touch ? touch.clientX : 0;
    startY = touch ? touch.clientY : 0;
    scrolling = false;
  }, { passive: true });

  // A finger that scrolls the page must not activate the control it started on.
  document.addEventListener("touchmove", (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    if (Math.abs(touch.clientX - startX) > 10 || Math.abs(touch.clientY - startY) > 10) {
      scrolling = true;
      if (pending) {
        clearTimeout(pending.timer);
        pending = null;
      }
    }
  }, { passive: true });

  document.addEventListener("touchend", (event) => {
    if (scrolling || !event.changedTouches.length) return;
    const node = event.target && event.target.closest ? event.target.closest(TAPPABLE) : null;
    if (!node) return;

    // Wait for the browser's own click. If it never comes, perform it here.
    const target = node;
    const item = {
      at: Date.now(),
      target: target,
      timer: setTimeout(() => {
        if (pending && pending.target === target) pending = null;
        target.click();
      }, 600)
    };
    pending = item;
  }, { passive: true });

  // Capture phase runs before React's onClick. A native click right after a
  // tap means the browser handled the tap already: cancel the fallback.
  document.addEventListener("click", (event) => {
    if (!pending) return;
    if (Date.now() - pending.at < 700 && pending.target.contains(event.target)) {
      clearTimeout(pending.timer);
      pending = null;
    }
  }, true);
}
