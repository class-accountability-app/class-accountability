// The arrow at the end of a card that folds: it points down while closed and
// up while open. It follows the <details> whose <summary> it sits in, also
// inside another fold. That <summary> needs `list-none`, or iPhones draw their
// own triangle as well. `small`: inside a small button.
export function FoldChevron({ small = false }: { small?: boolean }) {
  const size = small ? 14 : 20
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0 transition-transform [details[open]>summary_&]:-scale-y-100 motion-reduce:transition-none"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}
