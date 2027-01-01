// The little arrow in a small button that opens something under it: it points
// to the right while closed and turns down while open. Like FoldChevron, it
// follows the <details> whose <summary> it sits in, and that <summary> needs
// `list-none`.
export function SmallArrow() {
  return (
    <svg
      aria-hidden
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 transition-transform [details[open]>summary_&]:rotate-90 motion-reduce:transition-none"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}
