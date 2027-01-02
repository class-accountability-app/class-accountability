import { useRef } from 'react'

// The id for what a form is about to save (lib/sent-once.ts). Pressing again
// with the same words after 「送信できませんでした」 sends the same id, so the
// second try can't save it twice. Other words are another thing to save, and
// `saved()` makes the next one new even with the same words (two 声かけ).
export function useRequestId() {
  const last = useRef<{ id: string; words: string } | null>(null)
  return {
    idFor(words: unknown): string {
      const key = JSON.stringify(words)
      if (last.current?.words !== key) last.current = { id: crypto.randomUUID(), words: key }
      return last.current!.id
    },
    saved() {
      last.current = null
    },
  }
}
