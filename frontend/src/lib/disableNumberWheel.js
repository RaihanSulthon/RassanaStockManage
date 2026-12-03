// Browser default: scrolling the mouse wheel / trackpad over a focused
// <input type="number"> increments or decrements its value. That silently
// changes prices and quantities when the user only meant to scroll the page,
// so we drop focus from the input before the browser applies the change.
// The page (or modal) still scrolls as usual.
export function disableNumberInputWheel() {
  document.addEventListener(
    'wheel',
    (e) => {
      const el = document.activeElement
      if (el instanceof HTMLInputElement && el.type === 'number' && el.contains(e.target)) {
        el.blur()
      }
    },
    { capture: true, passive: true },
  )
}
