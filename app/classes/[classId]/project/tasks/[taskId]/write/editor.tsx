'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { EditorContent, useEditor } from '@tiptap/react'
import type { JSONContent } from '@tiptap/core'
import type { ErrorKey } from '@/lib/errors'
import { editorExtensions } from '@/lib/editor-extensions'
import { countDocument, type DocNode } from '@/lib/char-count'
import { MAX_DOCUMENT_CHARS } from '@/lib/doc-schema'
import { wordListsToHtml } from '@/lib/paste-word'
import { decideDraft, deleteDraft, dropStaleDrafts, readDraft, type LocalDraft } from '@/lib/local-draft'
import { ProgressBar } from '@/components/progress-bar'
import { currentDocument, restoreVersion } from './actions'
import { useAutosave } from './use-autosave'
import { celebrateTaskDone } from '@/lib/celebrate'
import { trySend } from '@/lib/try-send'
import { Toolbar } from './toolbar'
import { SaveStatus } from './save-status'
import { ConflictDialog, DraftDialog } from './conflict-dialog'
import { HistoryPanel } from './history-panel'
import { ExportMenu } from './export-menu'

// 「Study Pods で書く」 (Prompt 12): the editor for one of my document tasks (0030).
// Tiptap's hook API (useEditor + EditorContent): the editor lives in this
// one component, so the composable <Tiptap> provider adds nothing.
//
// The text is saved by useAutosave (lib/autosave.ts); unsaved typing waits in
// IndexedDB (lib/local-draft.ts). The count shown here is only a preview: the
// server recounts every save, and the progress logs follow its count.

type Initial = { content: JSONContent; version: number; updatedAt: string | null }

const COUNT_THROTTLE_MS = 150

export function Editor({
  userId,
  classId,
  className,
  taskId,
  title,
  targetAmount,
  doneAtStart,
  initial,
}: {
  userId: string
  classId: string
  className: string
  taskId: string
  title: string
  targetAmount: number | null
  // Whether the task was already done when the editor opened (0054).
  doneAtStart: boolean
  initial: Initial
}) {
  const t = useTranslations('editor')
  const tUnits = useTranslations('units')
  const tAmounts = useTranslations('amounts')
  const router = useRouter()

  const [count, setCount] = useState(() => countDocument(initial.content as DocNode))
  const countTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [offer, setOffer] = useState<LocalDraft | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [pdfPending, setPdfPending] = useState(false)

  // Built once: a new array each render would make Tiptap reapply its
  // options on every render.
  const extensions = useMemo(() => editorExtensions(), [])
  const editorProps = useMemo(
    () => ({
      attributes: {
        id: 'document-editor',
        'aria-label': t('label'),
        'aria-multiline': 'true',
        role: 'textbox',
        'aria-describedby': 'document-count-hint',
      },
      transformPastedHTML: wordListsToHtml,
    }),
    [t]
  )

  // Set below; onUpdate reads it at call time.
  const editRef = useRef<() => void>(() => {})

  const editor = useEditor({
    extensions,
    content: initial.content,
    // Rendered only in the browser: the server has no DOM for ProseMirror,
    // and rendering twice would mismatch on hydration.
    immediatelyRender: false,
    // The toolbar subscribes to what it needs (useEditorState); the rest of
    // the page doesn't re-render on every keystroke.
    shouldRerenderOnTransaction: false,
    editorProps,
    onUpdate: () => editRef.current(),
  })

  // The count follows every change to the text, typed or loaded (a restore,
  // a conflict choice, a draft), at most every 150 ms.
  useEffect(() => {
    if (!editor) return
    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged) return
      countTimer.current ??= setTimeout(() => {
        countTimer.current = null
        if (!editor.isDestroyed) setCount(countDocument(editor.getJSON() as DocNode))
      }, COUNT_THROTTLE_MS)
    }
    editor.on('transaction', onTransaction)
    return () => {
      editor.off('transaction', onTransaction)
      if (countTimer.current) clearTimeout(countTimer.current)
      countTimer.current = null
    }
  }, [editor])

  const autosave = useAutosave({
    editor,
    userId,
    taskId,
    initialVersion: initial.version,
    initialSavedAt: initial.updatedAt,
  })
  const { state, edit, flush, chooseMine, chooseTheirs, loaded, restoreDraft, openConflict, untouched } = autosave
  useEffect(() => {
    editRef.current = edit
  }, [edit])

  // On opening: drop old and other people's drafts, check the server still
  // has this version (Back can show an older page), then offer a draft back.
  useEffect(() => {
    if (!editor) return
    let cancelled = false
    // Before anything is typed: a draft is compared with the saved text, not
    // with what someone writes while the server is still answering.
    const opened = editor.getJSON()
    void (async () => {
      const now = Date.now()
      await dropStaleDrafts(userId, now)
      const [{ theirs }, draft] = await Promise.all([
        currentDocument(taskId).catch(() => ({ theirs: null })),
        readDraft(userId, taskId),
      ])
      if (cancelled || editor.isDestroyed) return

      let server: { version: number; content: JSONContent } = { version: initial.version, content: opened }
      if (theirs && theirs.version > initial.version && untouched()) {
        loaded(theirs)
        server = { version: theirs.version, content: theirs.content }
      }
      const decision = decideDraft(draft, { userId, ...server }, now)
      if (decision.kind === 'none') {
        if (decision.discard) void deleteDraft(userId, taskId)
      } else if (decision.kind === 'offer') {
        setOffer(decision.draft)
      } else if (theirs) {
        openConflict(decision.draft, theirs)
      }
    })()
    return () => {
      cancelled = true
    }
    // Once per editor: the initial version is fixed for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  // Leaving after a save: saving doesn't revalidate, and the board may still be
  // kept from before the writing (its count would be the old one).
  const savedHere = useRef(false)
  useEffect(() => {
    if (state.version !== initial.version) savedHere.current = true
  }, [state.version, initial.version])
  useEffect(
    () => () => {
      if (savedHere.current) router.refresh()
    },
    [router]
  )

  // 目標に届きました (0054): once a save has stored text that reaches the
  // target, the database has marked the task done; celebrate that once. A
  // task already done, or already over its target when the editor opened,
  // never celebrates here.
  const celebrated = useRef(doneAtStart || (targetAmount !== null && count >= targetAmount))
  useEffect(() => {
    if (celebrated.current || targetAmount === null || state.status !== 'saved' || count < targetAmount) return
    celebrated.current = true
    celebrateTaskDone(title, { taskId, userId })
  }, [state.status, count, targetAmount, title, taskId, userId])

  // PDF: the print page reads the saved text, so wait for the save first.
  useEffect(() => {
    if (pdfPending && state.status === 'saved') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot navigation once saving has finished
      setPdfPending(false)
      router.push(`/classes/${classId}/project/tasks/${taskId}/write/print`)
    }
  }, [pdfPending, state.status, router, classId, taskId])

  const amountText = (n: number) => tUnits('character_count', { count: n })
  const countLine =
    targetAmount === null ? amountText(count) : tAmounts('character_count', { logged: count, target: targetAmount })
  const tooLong = count > MAX_DOCUMENT_CHARS

  async function onRestore(versionId: string): Promise<{ error: ErrorKey | null }> {
    const result = await trySend(restoreVersion(taskId, state.version, versionId))
    if ('error' in result) return result
    if (result.status === 'saved' && result.content) {
      loaded({ content: result.content, version: result.version, updatedAt: result.updatedAt, charCount: 0 })
      setNotice(t('history.restored'))
      return { error: null }
    }
    if (result.status === 'conflict') {
      openConflict(
        { userId, targetId: taskId, content: (editor?.getJSON() as JSONContent | undefined) ?? initial.content, baseVersion: state.version, rev: 0, editedAt: Date.now() },
        result.theirs
      )
      return { error: null }
    }
    return { error: result.status === 'rejected' ? result.reason : 'generic' }
  }

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      {/* Soft pastel (2026-11-08): back to the board, the class and title,
          my count on Penna (my own work), then the toolbar and the page. */}
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <Link
          href={`/classes/${classId}/project`}
          className="print-hidden -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {t('back')}
        </Link>
        <div className="min-w-0 px-0.5">
          <p className="font-meta text-[13px] leading-7 text-muted [overflow-wrap:anywhere]">{className}</p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink [overflow-wrap:anywhere] lg:text-[36px]">{title}</h1>
        </div>

        <section aria-label={t('countLabel')} className="rule-card tint-penna flex flex-col gap-2 px-5 py-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className={`font-heading text-2xl leading-tight font-bold ${tooLong ? 'text-error' : 'text-ink'}`}>{countLine}</p>
            <div className="flex flex-wrap items-center gap-2">
              <HistoryPanel taskId={taskId} canRestore={state.status === 'saved'} onRestore={onRestore} />
              <ExportMenu
                title={title}
                getContent={() => (editor && !editor.isDestroyed ? editor.getJSON() : null)}
                onPdf={() => {
                  flush()
                  setPdfPending(true)
                }}
              />
            </div>
          </div>
          {targetAmount !== null && (
            <div className="flex h-7 items-center">
              <ProgressBar value={count} max={targetAmount} valueText={countLine} />
            </div>
          )}
          {/* Over 100,000 characters the server refuses the save, and the
              status line says so (errors.documentTooLong). */}
          <SaveStatus state={state} onSaveNow={flush} />
          {notice && (
            <p role="status" className="text-sm leading-7 text-ink">
              {notice}
            </p>
          )}
        </section>

        <Toolbar editor={editor} />
        <div className="rule-card min-h-[60dvh] px-5 py-7 sm:px-10 sm:py-10">
          <EditorContent editor={editor} className="doc-body" />
        </div>

        <p id="document-count-hint" className="px-0.5 text-[13px] leading-7 text-muted">
          {t('countHint')} {t('privacyNote')}
        </p>
      </div>

      <ConflictDialog
        theirs={state.status === 'conflict' ? state.theirs : null}
        mineCount={amountText(count)}
        onMine={chooseMine}
        onTheirs={chooseTheirs}
      />
      <DraftDialog
        editedAt={offer?.editedAt ?? null}
        count={offer ? amountText(countDocument(offer.content as DocNode)) : ''}
        onRestore={() => {
          if (offer) restoreDraft(offer)
          setOffer(null)
        }}
        onDiscard={() => {
          void deleteDraft(userId, taskId)
          setOffer(null)
        }}
      />
    </div>
  )
}
