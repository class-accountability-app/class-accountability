import { Suspense } from 'react'
import { createClient } from '@/lib/supabase/server'
import { LoginFlow } from './login-flow'

// Whether sign-up is limited to the university's addresses right now (0056's
// switch). Anything unexpected (no migration yet, an outage) reads as true,
// which is how the login screen behaved before the switch existed.
async function loadUniversityOnly(): Promise<boolean> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('signup_university_only')
    if (error || typeof data !== 'boolean') return true
    return data
  } catch {
    return true
  }
}

export default async function LoginPage() {
  const universityOnly = await loadUniversityOnly()
  return (
    <Suspense fallback={null}>
      <LoginFlow universityOnly={universityOnly} />
    </Suspense>
  )
}
