import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { accountType } from '@/lib/account-type'
import { SIGNED_OUT } from '@/lib/login-ended'
import { isOutsideApp } from '@/lib/nav'
import { isPublicPath, skipsNameCheck } from '@/lib/public-paths'
import { loginUnknown, patientFetch } from './no-answer'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: patientFetch },
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // Do not add logic between createServerClient and getUser() — this
  // call is what actually revalidates the token against Supabase.
  // getSession() would trust the cookie without checking.
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  // Sent by a page that was opened while logged in, which keeps what was typed.
  const isAction = request.method === 'POST' && request.headers.has('next-action')

  // Supabase can't be reached: nobody is sent to /login over that, because it
  // clears this device. The page asks again itself and, without an answer,
  // says that it didn't load (no-answer.ts). Nothing opens up by this: the
  // database checks the login on every query. An action isn't even started.
  if (!user && loginUnknown(error)) {
    return isAction ? new NextResponse('no answer', { status: 503, headers: { 'content-type': 'text/plain' } }) : supabaseResponse
  }

  if (!user && !isPublicPath(request.nextUrl.pathname)) {
    // The page asks for the login itself (lib/login-ended.ts). The type is
    // exactly this, or Next.js doesn't read the text.
    if (isAction) {
      return new NextResponse(SIGNED_OUT, { status: 401, headers: { 'content-type': 'text/plain' } })
    }
    // Remember where they were heading, so login can bring them back (e.g. a
    // class join link). safeNextPath checks it wherever it's read.
    const redirectUrl = request.nextUrl.clone()
    redirectUrl.pathname = '/login'
    redirectUrl.search = ''
    const next = request.nextUrl.pathname + request.nextUrl.search
    if (next !== '/') redirectUrl.searchParams.set('next', next)
    return NextResponse.redirect(redirectUrl)
  }

  if (user && needsNameCheck(request) && request.cookies.get(NAME_OK_COOKIE)?.value !== user.id) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('name_chosen_at, can_create_classes, is_student')
      .eq('id', user.id)
      .maybeSingle()

    if (profile && !(profile.name_chosen_at && accountType(profile))) {
      const redirectUrl = request.nextUrl.clone()
      redirectUrl.pathname = '/welcome'
      redirectUrl.search = ''
      const next = request.nextUrl.pathname + request.nextUrl.search
      if (next !== '/') redirectUrl.searchParams.set('next', next)
      const redirect = NextResponse.redirect(redirectUrl)
      // Keep any refreshed auth cookies from getUser() above.
      supabaseResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
      return redirect
    }

    // Chosen: skip this query on later requests. The cookie is only a
    // shortcut, never a permission, so it's fine that a student can edit it.
    // Keyed to the user id, so another account on this browser is checked.
    if (profile) {
      supabaseResponse.cookies.set(NAME_OK_COOKIE, user.id, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: request.nextUrl.protocol === 'https:',
        maxAge: 60 * 60 * 24 * 365,
      })
    }
  }

  // Must return this exact response object so refreshed cookies propagate.
  return supabaseResponse
}

// Set once the account has a display name and a type (see needsNameCheck). It
// holds the user id, so deleting an account clears it (settings/delete-account).
export const NAME_OK_COOKIE = 'name_ok'

// Whoever hasn't chosen a name yet, or whether they study or teach (0072), is
// sent to /welcome first. Only
// page loads: never a server action (POST), never /login, /auth/* or /welcome
// itself (no loops), never a file like /robots.txt.
function needsNameCheck(request: NextRequest): boolean {
  const { pathname } = request.nextUrl
  if (request.method !== 'GET') return false
  if (isOutsideApp(pathname) || skipsNameCheck(pathname)) return false
  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1)
  return !lastSegment.includes('.')
}
