import { linkParts } from '@/lib/link-text'

// Text someone typed, with its web addresses as links that open beside the
// app. Never HTML: every piece is drawn as text.
export function LinkedText({ children }: { children: string }) {
  return linkParts(children).map((part, i) =>
    part.href ? (
      <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-4">
        {part.text}
      </a>
    ) : (
      part.text
    )
  )
}
