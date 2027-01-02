import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { formatDateTime } from '@/lib/date'
import { Fold } from '@/components/fold'
import { LinkedText } from '@/components/linked-text'

type Supabase = Awaited<ReturnType<typeof createPageClient>>
export type Announcement = { id: string; body: string; created_at: string }

// The newest 3 announcements of a class (0036). Empty when there are none, or
// before that migration (the table isn't there yet).
export async function loadAnnouncements(supabase: Supabase, classId: string): Promise<Announcement[]> {
  const { data } = await supabase
    .from('class_announcements')
    .select('id, body, created_at')
    .eq('class_id', classId)
    .order('created_at', { ascending: false })
    .limit(3)
  return data ?? []
}

// 先生からのお知らせ (0036) for students, on the Country Rubble tint that marks
// anything from the teacher. Shows nothing when there are none. The newest one
// in full, the older ones under one line, so my tasks stay near. The board
// reads them with its other queries and passes them in as `rows`; elsewhere
// the card reads them itself.
export async function ClassAnnouncements({ classId, rows }: { classId: string; rows?: Announcement[] }) {
  const data = rows ?? (await loadAnnouncements(await createPageClient(), classId))
  if (data.length === 0) return null
  const [t, locale] = await Promise.all([getTranslations('organizer'), getLocale() as Promise<Locale>])
  const [newest, ...older] = data
  const item = (a: Announcement) => (
    <>
      <p className="text-[15px] leading-7 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        <LinkedText>{a.body}</LinkedText>
      </p>
      <p className="font-meta text-xs leading-7 text-muted">{formatDateTime(a.created_at, locale)}</p>
    </>
  )

  return (
    <section aria-labelledby="announcements-heading" className="rule-card tint-rubble flex flex-col px-5 py-5">
      <h2 id="announcements-heading" className="font-meta text-xs leading-7 font-bold tracking-[0.04em] text-ink">
        {t('fromTeacher')}
      </h2>
      {item(newest)}
      {older.length > 0 && (
        <Fold small label={t('olderAnnouncements', { count: older.length })}>
          <ul className="flex flex-col">
            {older.map((a) => (
              <li key={a.id} className="border-t border-dashed border-ink/15 py-1.5">
                {item(a)}
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </section>
  )
}
