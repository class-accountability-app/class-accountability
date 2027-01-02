import { Suspense } from 'react'
import type { Metadata, ResolvingMetadata } from 'next'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { safeNextPath } from '@/lib/auth/next-path'
import { pageTitle } from '@/lib/page-title'
import { createPageClient } from '@/lib/supabase/server'
import { LoginFlow } from './login-flow'

// A class or team link shared on LINE leads a visitor who isn't logged in, the
// preview's robot included, to this page: the preview keeps the app's name and
// picture and doesn't say 「ログイン」.
export async function generateMetadata(_: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  const [own, { openGraph }, t] = await Promise.all([pageTitle('login'), parent, getTranslations('metadata')])
  return { ...own, openGraph: { ...openGraph, title: t('title') } as Metadata['openGraph'] }
}

// Whether sign-up is limited to the university's addresses right now (0056's
// switch). Anything unexpected (no migration yet, an outage) reads as true,
// which is how the login screen behaved before the switch existed.
async function loadUniversityOnly(): Promise<boolean> {
  try {
    const supabase = await createPageClient()
    const { data, error } = await supabase.rpc('signup_university_only')
    if (error || typeof data !== 'boolean') return true
    return data
  } catch {
    return true
  }
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  // Still logged in (a bookmark, the browser's own suggestion, a login in
  // another tab): on to the app. The login screen clears what this device
  // still has to send, for whoever uses it next.
  const supabase = await createPageClient()
  const [{ data }, { next }] = await Promise.all([supabase.auth.getUser(), searchParams])
  if (data.user) redirect(safeNextPath(Array.isArray(next) ? next[0] : next))

  const universityOnly = await loadUniversityOnly()
  return (
    <Suspense fallback={null}>
      <LoginFlow universityOnly={universityOnly} />
    </Suspense>
  )
}
