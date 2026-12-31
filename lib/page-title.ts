import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import type messages from '@/messages/ja.json'

// The page's own name for the browser's tab, the history and screen readers
// (WCAG 2.4.2). The root layout adds 「｜Study Pods」. The words are plain
// names, never a class, a project or a person: no extra query, and nothing of
// a team in the browser's history.
export async function pageTitle(name: keyof typeof messages.pageTitles): Promise<Metadata> {
  const t = await getTranslations('pageTitles')
  return { title: t(name) }
}
