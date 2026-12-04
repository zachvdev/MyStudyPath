/* Tiny DOM helpers that don't belong to any one component. */

/* Scroll the step pane (desktop) or the page (smaller screens) back to the top, after the next paint. */
export function toTop() {
  requestAnimationFrame(() => {
    const pane = document.querySelector<HTMLElement>(".layout > .panel");
    if (pane) pane.scrollTop = 0;
    window.scrollTo(0, 0);
  });
}
export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const finePointer = () => typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
export const cx = (...a: (string | false | null | undefined | 0)[]) => a.filter(Boolean).join(" ");
