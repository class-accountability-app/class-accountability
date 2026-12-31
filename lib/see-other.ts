import { NextResponse } from 'next/server'
import { appOrigin } from './app-origin'

// "Done, now look at this page": how a route handler ends a form or a plain
// link. Two things matter:
// - The whole address, never only the path. After a sign-out that answered with
//   "/login" alone, iPhone Safari showed "the address is invalid" instead of
//   the page (most likely together with our service worker, public/sw.js). The origin comes from appOrigin(), not from
//   request.url, which says "localhost" in a build run on 127.0.0.1.
// - 303, so the browser opens the page with GET. A 307 sends the form again.
export async function seeOther(path: string): Promise<NextResponse> {
  return NextResponse.redirect(new URL(path, await appOrigin()), 303)
}
