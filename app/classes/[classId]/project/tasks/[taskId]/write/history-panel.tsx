'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { JSONContent } from '@tiptap/core'
import type { Locale } from '@/i18n/config'
import type { ErrorKey } from '@/lib/errors'
import { formatDateTime } from '@/lib/date'
import { closeDialog, openDialog } from '@/lib/dialog'
import { trySend } from '@/lib/try-send'
import { DocView } from '@/components/doc-view'
import { useStepFocus } from '@/components/use-step-focus'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { ReloadButton } from '@/components/reload-button'
import { getVersion, listVersions, type VersionItem } from './actions'

type Preview = { item: VersionItem; content: JSONContent }

// 履歴 (Prompt 12): the kept versions, newest first (0019 keeps one per 10
// minutes of writing, plus one before each restore or conflict choice, the
// newest 50). Pick one to read it; この版に戻す asks first, and only once
// everything typed is saved (canRestore), so a restore never races autosave.
export function HistoryPanel({
  taskId,
  canRestore,
  onRestore,
}: {
  taskId: string
  canRestore: boolean
  onRestore: (versionId: string) => Promise<{ error: ErrorKey | null }>
}) {
  const t = useTranslations('editor.history')
  const tUnits = useTranslations('units')
  const tErrors = useTranslations('errors')
  const locale = useLocale() as Locale
  const dialogRef = useRef<HTMLDialogElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [open, setOpen] = useState(false)
  const [versions, setVersions] = useState<VersionItem[] | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [confirming, setConfirming] = useState(false)
  const { openerRef: restoreRef, stepRef: confirmRef } = useStepFocus<HTMLParagraphElement>(confirming)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)

  useEffect(() => {
    if (open) openDialog(dialogRef.current)
    else closeDialog(dialogRef.current)
  }, [open])

  // The 「見る」 button is gone once its version is shown: on to the title, which
  // says which version this is.
  useEffect(() => {
    if (preview) titleRef.current?.focus()
  }, [preview])

  async function show() {
    setOpen(true)
    setVersions(null)
    setPreview(null)
    setConfirming(false)
    setError(null)
    const result = await trySend(listVersions(taskId))
    setError(result.error)
    setVersions('versions' in result ? result.versions : [])
  }

  async function view(item: VersionItem) {
    setError(null)
    setConfirming(false)
    const result = await trySend(getVersion(taskId, item.id))
    if (result.error) setError(result.error)
    else if (!result.content) setError('generic')
    else setPreview({ item, content: result.content })
  }

  async function restore() {
    if (!preview) return
    setWorking(true)
    setError(null)
    const result = await onRestore(preview.item.id).catch(() => ({ error: 'generic' as const }))
    setWorking(false)
    if (result.error) setError(result.error)
    else setOpen(false)
  }

  const when = (item: VersionItem) => formatDateTime(item.createdAt, locale)

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        onClick={show}
        className={`${secondaryButtonClass} h-11 px-4 text-sm`}
      >
        {t('open')}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby="history-title"
        onCancel={(e) => {
          e.preventDefault()
          setOpen(false)
        }}
        onClose={() => {
          setOpen(false)
          openerRef.current?.focus()
        }}
        className="pop-up m-auto flex max-h-[min(90dvh,760px)] w-[calc(100%-2rem)] max-w-2xl flex-col rounded-[20px] bg-surface p-0 text-ink shadow-[inset_0_0_0_1px_var(--border)] backdrop:bg-ink/40 [&:not([open])]:hidden"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-2">
          <h2 ref={titleRef} id="history-title" tabIndex={-1} className="font-heading text-[17px] leading-7 font-bold outline-none">
            {preview ? t('previewTitle', { when: when(preview.item) }) : t('title')}
          </h2>
          <button
            type="button"
            onClick={() => (preview ? setPreview(null) : setOpen(false))}
            className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-accent-text underline underline-offset-4"
          >
            {t('close')}
          </button>
        </div>

        {/* A version has nothing in it to Tab to, so the box itself takes the
            focus: the arrow keys scroll it. */}
        <div role="region" aria-labelledby="history-title" tabIndex={0} className="flex-1 overflow-y-auto px-5 py-3">
          {error && (
            <p role="alert" className="mb-2 text-sm font-semibold text-accent-text">
              {tErrors(error)}
              {error === 'newVersion' && <ReloadButton />}
            </p>
          )}
          {preview ? (
            <DocView content={preview.content} />
          ) : versions === null ? (
            <p className="text-sm leading-7 text-muted">{t('loading')}</p>
          ) : (
            <>
              <p className="text-[13px] leading-7 text-muted">{t('intro')}</p>
              {versions.length === 0 ? (
                <p className="text-sm leading-7 text-muted">{t('empty')}</p>
              ) : (
                <ul className="flex flex-col">
                  {versions.map((v) => (
                    <li key={v.id} className="flex items-center justify-between gap-3 border-b border-dashed border-border py-1.5 last:border-b-0">
                      <span className="flex min-w-0 flex-col">
                        <span className="font-meta text-[13px] leading-6">
                          {t('item', { when: when(v), count: tUnits('character_count', { count: v.charCount }) })}
                        </span>
                        <span className="text-xs leading-5 text-muted">{t(`reason.${v.reason}`)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => view(v)}
                        className="inline-flex min-h-11 shrink-0 items-center px-1 text-sm font-semibold text-accent-text underline underline-offset-4"
                      >
                        {t('preview')}
                        <span className="sr-only">：{when(v)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        {preview && (
          <div className="flex flex-col gap-2 border-t border-border px-5 py-3">
            {!canRestore ? (
              <p className="text-sm leading-7 text-muted">{t('restoreWait')}</p>
            ) : confirming ? (
              <div role="group" aria-labelledby="restore-confirm" className="flex flex-col gap-2">
                <p ref={confirmRef} id="restore-confirm" tabIndex={-1} className="text-sm leading-7 outline-none">
                  {t('restoreConfirm')}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={working} onClick={restore} className={primaryButtonClass}>
                    {t('restoreYes')}
                  </button>
                  <button type="button" disabled={working} onClick={() => setConfirming(false)} className={secondaryButtonClass}>
                    {t('restoreNo')}
                  </button>
                </div>
              </div>
            ) : (
              <button ref={restoreRef} type="button" onClick={() => setConfirming(true)} className={`${secondaryButtonClass} self-start`}>
                {t('restore')}
              </button>
            )}
          </div>
        )}
      </dialog>
    </>
  )
}
