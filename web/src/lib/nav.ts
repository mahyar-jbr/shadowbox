/**
 * Screen moves slide: forward from the right, back from the left (styles/layout.css).
 * Links that move with a view transition mark their direction just before they go.
 */
export function markMove(direction: "forward" | "back"): void {
  document.documentElement.dataset.sbNav = direction;
}
