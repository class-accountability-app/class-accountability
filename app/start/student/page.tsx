import { redirect } from 'next/navigation'

// Where 「学生としてはじめる」 on the landing page leads. Logged out, the proxy
// sends it through login, and a new account through /welcome, which registers
// it as a student without asking (lib/first-run.ts). Everyone who gets here has
// a type already, so they just go Home, a teacher included.
export default function StudentStartPage() {
  redirect('/')
}
