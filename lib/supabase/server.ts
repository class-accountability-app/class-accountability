import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { hearDatabase, hearLogin, patientFetch } from './no-answer'

// For pages and what they are made of: whatever Supabase didn't answer throws,
// and app/error.tsx offers to try again. no-answer.test.ts refuses a page with
// createClient().
export async function createPageClient() {
  return hearDatabase(await createClient())
}

// For server actions and route handlers, which answer a failed query with an
// error key of their own. Only a login nobody could check throws.
export async function createClient() {
  const cookieStore = await cookies()

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: patientFetch },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Called from a Server Component — safe to ignore because
            // middleware refreshes the session on every request.
          }
        },
      },
    }
  )
  return hearLogin(supabase)
}
