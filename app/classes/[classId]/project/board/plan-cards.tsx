import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { formatDate, formatDateWithWeekday } from '@/lib/date'
import type { checkinStatus } from '@/lib/checkin'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from '@/components/buttons'

// 次のチェックイン and 次の打ち合わせ. The board shows them twice: above the
// tasks on phones and in the right-hand column from 1024px, so `where` keeps
// the two copies' heading ids apart.
export async function PlanCards({
  classId,
  where,
  round,
  nextMeeting,
  openPolls,
  hasMeetings,
  locale,
}: {
  classId: string
  where: 'top' | 'side'
  // When my share for this round is due (lib/checkin.ts). Null once the
  // project's deadline has passed: nothing is asked, the feed stays.
  round: ReturnType<typeof checkinStatus> | null
  // The nearest confirmed meeting, with its time already as text.
  nextMeeting: { id: string; title: string; when: string } | null
  // Polls still being answered, the ones that wait for me first. `toAnswer`:
  // how many of the times still to come I haven't answered.
  openPolls: { id: string; title: string; toAnswer: number }[]
  // There are meetings or polls to look at: the way to the list, which has the
  // notes of the past ones.
  hasMeetings: boolean
  locale: Locale
}) {
  const t = await getTranslations('project')
  const meetingsHref = `/classes/${classId}/project/meetings`
  // The card's title is the meeting, else the first poll.
  const headingId = `meeting-heading-${where}`
  const headingClass = 'font-heading text-[17px] leading-7 font-bold text-ink [overflow-wrap:anywhere]'
  const pollRow = (poll: (typeof openPolls)[number], first: boolean) => {
    const title = t('meetingCard.voting', { title: poll.title })
    return (
      <div key={poll.id} className={first ? '' : 'mt-3.5 border-t border-dashed border-border pt-3.5'}>
        {first ? (
          <h2 id={headingId} className={headingClass}>
            {title}
          </h2>
        ) : (
          <h3 className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{title}</h3>
        )}
        <p className="text-[13px] leading-7 text-muted">
          {poll.toAnswer > 0 ? t('meetingCard.toAnswer', { count: poll.toAnswer }) : t('meetingCard.answered')}
        </p>
        {poll.toAnswer > 0 ? (
          <div className="pt-1.5">
            <Link href={`${meetingsHref}/${poll.id}`} className={`${secondaryButtonClass} w-full`}>
              {t('meetingCard.vote')}
            </Link>
          </div>
        ) : (
          <Link href={`${meetingsHref}/${poll.id}`} className={smallButtonClass}>
            {t('meetingCard.change')}
          </Link>
        )}
      </div>
    )
  }
  return (
    <>
      <section aria-labelledby={`checkin-heading-${where}`} className="rule-card flex flex-col px-5 py-5">
        <p className="font-meta text-xs leading-7 font-bold tracking-[0.04em] text-accent-text">{t('checkin.kicker')}</p>
        <h2 id={`checkin-heading-${where}`} className="font-heading text-[17px] leading-7 font-bold text-ink">
          {round ? formatDateWithWeekday(round.nextDueOn, locale) : t('checkin.pausedTitle')}
        </h2>
        <p className="text-[13px] leading-7 text-muted">
          {!round
            ? t('checkin.paused')
            : round.submitted
              ? t('checkin.done', { from: formatDate(round.nextRoundStart, locale) })
              : round.daysUntilDue > 0
                ? t('checkin.left', { count: round.daysUntilDue })
                : t('checkin.today')}
        </p>
        <div className="flex flex-wrap gap-2.5 pt-3.5">
          {round && !round.submitted && (
            <Link href={`/classes/${classId}/project/checkin`} className={`${primaryButtonClass} flex-1`}>
              {t('checkin.submit')}
            </Link>
          )}
          <Link href={`/classes/${classId}/project/checkins`} className={`${secondaryButtonClass} flex-1`}>
            {t('checkin.feed')}
          </Link>
        </div>
      </section>

      <section aria-labelledby={headingId} className="rule-card flex flex-col px-5 py-5">
        <p className="font-meta text-xs leading-7 font-bold tracking-[0.04em] text-accent-text">{t('meetingCard.kicker')}</p>
        {(nextMeeting || openPolls.length === 0) && (
          <>
            <h2 id={headingId} className={headingClass}>
              {nextMeeting ? nextMeeting.title : t('meetingCard.none')}
            </h2>
            {nextMeeting && <p className="text-[13px] leading-7 text-muted">{nextMeeting.when}</p>}
            <div className="pt-3.5">
              <Link href={nextMeeting ? `${meetingsHref}/${nextMeeting.id}` : `${meetingsHref}/new`} className={`${secondaryButtonClass} w-full`}>
                {nextMeeting ? t('meetingCard.open') : t('meetingCard.pick')}
              </Link>
            </div>
          </>
        )}
        {openPolls.map((poll, i) => pollRow(poll, !nextMeeting && i === 0))}
        {hasMeetings && (
          <div className="flex justify-center pt-1.5">
            <Link href={meetingsHref} className={smallButtonClass}>
              {t('meetingCard.all')}
            </Link>
          </div>
        )}
      </section>
    </>
  )
}
