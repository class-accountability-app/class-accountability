// The arrow at the end of a card that folds: it points down while closed and
// up while open. The <details> around it needs the class `group`, and its
// <summary> `list-none`, or iPhones draw their own triangle as well.
export function FoldChevron() {
  return (
    <svg
      aria-hidden
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 transition-transform group-open:-scale-y-100 motion-reduce:transition-none"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}
