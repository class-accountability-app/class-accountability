import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { welcomeHref, type WelcomeRole } from '@/lib/first-run'

const ROLES: WelcomeRole[] = ['student', 'teacher']

// 「Study Pods をどう使いますか？」 (2026-12-24): two links, not a form. Here the
// answer is only the next page's address, so Back works; the name step saves it.
export async function RoleQuestion({ next }: { next: string }) {
  const t = await getTranslations('welcome.role')
  return (
    <>
      <div>
        <p className="font-meta text-[13px] leading-7 text-muted">{t('eyebrow')}</p>
        <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('title')}</h1>
      </div>
      <ul className="flex flex-col gap-3.5">
        {ROLES.map((role) => (
          <li key={role}>
            <Link
              href={welcomeHref(next, role)}
              className="rule-card flex min-h-[88px] items-center justify-between gap-4 px-5 py-4 hover:bg-surface-container"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-[17px] leading-7 font-bold text-ink">{t(`${role}.title`)}</span>
                <span className="text-sm leading-6 text-muted">{t(`${role}.body`)}</span>
              </span>
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-ink">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-[13px] leading-6 text-muted">{t('note')}</p>
    </>
  )
}
