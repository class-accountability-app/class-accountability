import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import type { JoinRequest } from '@/app/classes/[classId]/asks'
import { formatSlot, type PollAsk } from '@/app/classes/[classId]/project/meetings/load'
import { secondaryButtonClass } from '@/components/buttons'
import { JoinRequestRow } from '@/components/team/join-requests'

const ROW = 'flex flex-col gap-2 border-b border-dashed border-ink/15 py-3 first:pt-0 last:border-b-0 last:pb-0'

// あなたの返事を待っています (2027-01-01): what the others can't go on with
// until I answer, from all my classes: requests to join my team, invitations to
// a team, and meeting polls with times I haven't answered. Gone when there is
// nothing. Hudson: needs attention.
export async function WaitingCard({
  requests,
  invitedTo,
  polls,
  classNames,
  locale,
  focusAfter,
}: {
  requests: JoinRequest[]
  invitedTo: string[] // class ids
  polls: PollAsk[]
  // Every class I study in; its name is said only when there are several.
  classNames: ReadonlyMap<string, string>
  locale: Locale
  focusAfter: string
}) {
  if (requests.length + invitedTo.length + polls.length === 0) return null
  const [t, tProject] = await Promise.all([getTranslations('home.waiting'), getTranslations('project')])
  const inClass = (id: string) =>
    classNames.size > 1 ? <p className="font-meta text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">{classNames.get(id)}</p> : null
  const answer = `${secondaryButtonClass} h-11 self-start px-4 text-sm`

  return (
    <section aria-labelledby="waiting-heading" className="rule-card tint-hudson flex flex-col gap-3 px-5 py-5">
      <h2 id="waiting-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
        {t('heading')}
      </h2>
      <ul className="flex flex-col">
        {requests.map((request) => (
          <li key={request.id} className={ROW}>
            <JoinRequestRow request={request} above={inClass(request.classId)} focusAfter={focusAfter} />
          </li>
        ))}
        {invitedTo.map((id) => (
          <li key={id} className={ROW}>
            <p className="text-sm leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{t('invitation', { className: classNames.get(id) ?? '' })}</p>
            <Link href={`/classes/${id}#invitations`} className={answer}>
              {t('seeInvitation')}
            </Link>
          </li>
        ))}
        {polls.map((poll) => (
          <li key={poll.id} className={ROW}>
            <div>
              {inClass(poll.classId)}
              <p className="text-sm leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{t('poll', { title: poll.title })}</p>
              <p className="text-[13px] leading-6 text-ink">{tProject('meetingCard.toAnswer', { count: poll.toAnswer })}</p>
              {poll.voteBy && <p className="text-[13px] leading-6 text-ink">{tProject('vote.by', { when: formatSlot(poll.voteBy, locale) })}</p>}
            </div>
            <Link href={`/classes/${poll.classId}/project/meetings/${poll.id}`} className={answer}>
              {tProject('meetingCard.vote')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
