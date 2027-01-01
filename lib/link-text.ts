// Web addresses inside plain text (2027-01-01), so a teacher's announcement
// can carry one that opens with a tap. The text itself is never read as HTML:
// this only cuts it into pieces, and components/linked-text.tsx draws them.

export type TextPart = { text: string; href?: string }

// The characters an address is made of. Anything else ends it, so Japanese
// can follow without a space: 「https://example.comを見てください」.
const ADDRESS = /https?:\/\/[\w\-.~:/?#[\]@!$&'()*+,;=%]+/gi

// A sentence's own punctuation at the end is not part of the address, nor is
// a bracket that was opened before it.
function trimEnd(address: string): string {
  let url = address
  for (;;) {
    const last = url.at(-1) ?? ''
    const opener = last === ')' ? '(' : last === ']' ? '[' : null
    const extra = opener ? url.split(last).length > url.split(opener).length : /[.,:;!?'*]/.test(last)
    if (!extra) return url
    url = url.slice(0, -1)
  }
}

function isAddress(url: string): boolean {
  try {
    return new URL(url).hostname.includes('.')
  } catch {
    return false
  }
}

export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = []
  let from = 0
  for (const match of text.matchAll(ADDRESS)) {
    const url = trimEnd(match[0])
    if (!isAddress(url)) continue
    if (match.index > from) parts.push({ text: text.slice(from, match.index) })
    parts.push({ text: url, href: url })
    from = match.index + url.length
  }
  if (from < text.length) parts.push({ text: text.slice(from) })
  return parts
}
