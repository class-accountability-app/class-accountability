'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { RuleSnap } from '@/components/rule-snap'
import { RenewClassCode } from '@/components/teacher/renew-class-code'
import { closeDialog, openDialog } from '@/lib/dialog'

// クラスに招待する (screen 06): the join link, its QR code, and the
// full-screen view for the classroom projector.
//
// `url` is the full https://…/join/{code} link: what コピー copies, what the
// QR code encodes and what the PNG encodes. `shortUrl` is only for reading.
// `qrSvg` is made on our server (lib/qr.ts); it contains nothing but squares.
export function InviteCard({
  url,
  shortUrl,
  code,
  groupedCode,
  classTitle,
  qrSvg,
  renewClassId,
  notice,
}: {
  url: string
  shortUrl: string
  code: string
  groupedCode: string
  classTitle: string
  qrSvg: string
  /** The organizer only: offers 新しいコードにする (0065). */
  renewClassId?: string
  /** Nobody new can join right now: said before the link and the QR code. */
  notice?: 'teacher' | 'student'
}) {
  const t = useTranslations('invite')
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [announcement, setAnnouncement] = useState('')
  const [presenting, setPresenting] = useState(false)

  async function copy() {
    setAnnouncement('')
    try {
      await navigator.clipboard.writeText(url)
      // A fresh string each time, so pressing twice is announced twice.
      requestAnimationFrame(() => setAnnouncement(t('copied')))
    } catch {
      // No clipboard permission (some in-app browsers): select the link so
      // the student can copy it by hand.
      inputRef.current?.select()
      requestAnimationFrame(() => setAnnouncement(t('copyFailed')))
    }
  }

  async function savePng() {
    const { qrPngDataUrl } = await import('@/lib/qr')
    const link = document.createElement('a')
    link.href = await qrPngDataUrl(url)
    link.download = `study-pods-join-${code}.png`
    link.click()
  }

  const inputId = `${id}-link`

  // On the notebook rule (Prompt 13a): a .rule-card with 14px padding and
  // text on 28px lines. With the 28px copy-result line, the field, QR row,
  // button and gaps come to 13 whole lines; RuleSnap only steps in if the
  // QR hint wraps to a fourth line.
  return (
    <section aria-labelledby={`${id}-heading`} className="rule-card w-full px-5 py-5">
      <RuleSnap>
        <div className="flex flex-col gap-3.5">
          <h2 id={`${id}-heading`} className="font-heading text-xl leading-7 font-bold text-ink">
            {t('heading')}
          </h2>
          {notice ? (
            <p className="rounded-lg bg-tint-hudson px-3.5 py-2 text-sm leading-7 font-semibold text-ink">
              {t(`noNewStudents.${notice}`)}{' '}
              {notice === 'teacher' && (
                <a href="#class-plan" className="inline-flex min-h-11 items-center underline underline-offset-4">
                  {t('noNewStudents.toPlan')}
                </a>
              )}
            </p>
          ) : (
            <p className="text-sm leading-7 text-ink/85">{t('body')}</p>
          )}

          <label htmlFor={inputId} className="text-sm leading-7 font-semibold text-ink">
            {t('linkLabel')}
          </label>
          <div className="-mt-2 flex gap-2">
            {/* Shows the short form; コピー copies the full link. */}
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              readOnly
              value={shortUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="h-11 w-full min-w-0 rounded-lg border border-outline bg-surface px-3.5 font-meta text-ink"
            />
            <button
              type="button"
              onClick={copy}
              className="btn h-11 shrink-0 rounded-full border border-ink bg-surface px-4 text-sm font-semibold text-ink"
            >
              {t('copy')}
            </button>
          </div>
          <p aria-live="polite" className="-mt-2 min-h-[1lh] text-xs leading-7 text-muted">
            {announcement}
          </p>

          <div className="flex items-center gap-4">
            <div
              role="img"
              aria-label={t('qrLabel', { url: shortUrl })}
              className="w-[134px] shrink-0 rounded-lg border border-border bg-surface p-1 [&>svg]:block [&>svg]:h-auto [&>svg]:w-full"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
            <div className="flex flex-col gap-1.5">
              <p className="text-[15px] leading-7 font-semibold text-muted">{t('qrHint')}</p>
              <button
                type="button"
                onClick={savePng}
                className="min-h-11 self-start px-1 text-sm font-semibold text-accent-text underline underline-offset-4"
              >
                {t('savePng')}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPresenting(true)}
            className="btn flex h-12 w-full items-center justify-center rounded-full border border-ink bg-surface text-[15px] font-semibold text-ink"
          >
            {t('present')}
          </button>

          <p className="text-[13px] leading-7 text-muted">{t('anyMemberCanShare')}</p>
        </div>
      </RuleSnap>

      {renewClassId && <RenewClassCode classId={renewClassId} code={code} />}

      {presenting && (
        <PresentDialog
          classTitle={classTitle}
          shortUrl={shortUrl}
          groupedCode={groupedCode}
          qrSvg={qrSvg}
          onClose={() => setPresenting(false)}
        />
      )}
    </section>
  )
}

// 授業で映す: the QR code as big as the screen allows, the short link and
// the code in large type. Nothing personal: no member names, no email.
// A native <dialog> opened with showModal() closes on Esc by itself and keeps
// focus inside; it also asks for full screen, and leaving full screen (Esc
// again, or the browser's own control) closes it too.
function PresentDialog({
  classTitle,
  shortUrl,
  groupedCode,
  qrSvg,
  onClose,
}: {
  classTitle: string
  shortUrl: string
  groupedCode: string
  qrSvg: string
  onClose: () => void
}) {
  const t = useTranslations('invite')
  const dialogRef = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    openDialog(dialog)
    // Full screen is a nicety: some browsers (iOS Safari) refuse, and the
    // dialog already covers the viewport.
    dialog.requestFullscreen?.().catch(() => {})

    function onFullscreenChange() {
      if (!document.fullscreenElement) closeDialog(dialog)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${id}-title`}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        closeDialog(e.currentTarget)
      }}
      className="pop-up m-0 h-dvh max-h-none w-dvw max-w-none bg-surface p-0 text-ink backdrop:bg-ink/60"
    >
      <div className="flex h-full w-full flex-col items-center justify-center gap-[2.5vh] px-6 py-6">
        <button
          type="button"
          onClick={() => closeDialog(dialogRef.current)}
          className="btn absolute top-4 right-4 min-h-12 rounded-full border border-ink bg-surface px-5 text-base font-semibold text-ink"
        >
          {t('close')}
        </button>

        <h2 id={`${id}-title`} className="font-heading text-[clamp(1.5rem,4vh,3rem)] font-bold">
          {classTitle}
        </h2>
        <div
          role="img"
          aria-label={t('qrLabel', { url: shortUrl })}
          className="aspect-square w-[min(62vh,86vw)] [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />
        <p className="font-meta text-[clamp(1.5rem,5vh,3.5rem)] leading-tight font-bold break-all text-center">
          {shortUrl}
        </p>
        <p className="flex items-baseline gap-4 font-meta leading-none">
          <span className="text-[clamp(1rem,2.6vh,1.75rem)] text-muted">{t('codeLabel')}</span>
          <span className="text-[clamp(2rem,7vh,5rem)] font-bold tracking-[0.12em]">
            {groupedCode}
          </span>
        </p>
      </div>
    </dialog>
  )
}
