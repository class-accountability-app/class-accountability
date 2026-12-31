'use client'

import { useTranslations } from 'next-intl'

// 読み込み直す: after 「Study Pods が新しくなった」 (lib/try-send.ts), the only
// thing that helps. Sits at the end of the sentence that asks for it.
export function ReloadButton() {
  const t = useTranslations('common')
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="ml-2 inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
    >
      {t('reloadPage')}
    </button>
  )
}
