export const sortTransition = { duration: 150, easing: "ease-out" };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export function getSortTransition() {
  return reducedMotion.matches ? null : sortTransition;
}
