// Text that somebody can see (2027-01-02). trim() takes the spaces away, but not
// characters that draw nothing: a zero-width space, a Hangul filler, an empty
// braille pattern. A name made only of those was accepted and left a blank
// where the team should read who it is.

const INVISIBLE = /[\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\u2800]/gu

// What was typed without the spaces around it, or '' when there is nothing to
// see in it. Inside a text such characters stay: they join the parts of an
// emoji (👩‍💻) and some scripts need them.
export function visibleText(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : ''
  return text.replace(INVISIBLE, '') === '' ? '' : text
}
