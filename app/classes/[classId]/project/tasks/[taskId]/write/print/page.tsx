import type { Metadata } from 'next'
import Link from 'next/link'
import { connection } from 'next/server'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { secondaryButtonClass } from '@/components/buttons'
import type { JSONContent } from '@tiptap/core'
import { createPageClient } from '@/lib/supabase/server'
import { EMPTY_DOCUMENT } from '@/lib/doc-schema'
import { DocView } from '@/components/doc-view'
import { PrintButton } from '@/components/print-button'

type Params = Promise<{ classId: string; taskId: string }>

// The page title is the task's title alone: Chrome's "Save as PDF" names
// the file after it (期末レポート.pdf).
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { taskId } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return {}
  const { data } = await supabase
    .from('project_tasks')
    .select('title')
    .eq('id', taskId)
    .eq('owner_id', user.id)
    .maybeSingle<{ title: string }>()
  return data ? { title: { absolute: data.title } } : {}
}

// The PDF view (Prompt 12): the saved text alone, on A4 (globals.css @page),
// printed with the browser's own dialog. Page numbers come from @page's
// margin boxes (Chrome and Edge). No title is added, as in the .docx. The
// document is rendered from its JSON as React elements (components/doc-view),
// never as HTML.
export default async function PrintPage({ params }: { params: Params }) {
  await connection()
  const { classId, taskId } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: target }, { data: doc }, t] = await Promise.all([
    supabase
      .from('project_tasks')
      .select('title, input_mode')
      .eq('id', taskId)
      .eq('owner_id', user.id)
      .maybeSingle<{ title: string; input_mode: string }>(),
    supabase
      .from('task_documents')
      .select('content')
      .eq('task_id', taskId)
      .eq('user_id', user.id)
      .maybeSingle<{ content: JSONContent }>(),
    getTranslations('editor.print'),
  ])
  if (!target || target.input_mode !== 'document') redirect(`/classes/${classId}/project`)

  const content = doc?.content?.content?.length ? doc.content : EMPTY_DOCUMENT

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6 print:p-0">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 print:gap-0">
        <div className="print-hidden flex flex-col gap-2 px-0.5">
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink [overflow-wrap:anywhere] lg:text-[36px]">
            {t('title', { title: target.title })}
          </h1>
          <p className="text-sm leading-7 text-muted">{t('hint')}</p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <PrintButton label={t('print')} />
            <Link
              href={`/classes/${classId}/project/tasks/${taskId}/write`}
              className={secondaryButtonClass}
            >
              {t('back')}
            </Link>
          </div>
        </div>
        <div className="rule-card px-5 py-7 sm:px-10 sm:py-10 print:bg-transparent print:p-0 print:shadow-none">
          <DocView content={content} className="doc-print" />
        </div>
      </div>
    </div>
  )
}
