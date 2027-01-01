import { getTranslations } from 'next-intl/server'
import { InvitationActions } from '@/app/classes/[classId]/invitation-actions'
import type { JoinRequest } from '@/app/classes/[classId]/asks'

// One person who wants to join my team, with the two answers. Any member may
// answer. Also on Home's card of things that wait for me, with the class `above`.
export async function JoinRequestRow({ request, above, focusAfter }: { request: JoinRequest; above?: React.ReactNode; focusAfter: string }) {
  const [t, tCommon] = await Promise.all([getTranslations('pods'), getTranslations('common')])
  return (
    <div className="flex flex-col gap-2">
      <div>
        {above}
        <p className="text-sm leading-7 font-semibold text-ink [overflow-wrap:anywhere]">
          {t('requestLine', { name: request.name ?? tCommon('unknownPerson') })}
        </p>
      </div>
      <InvitationActions invitationId={request.id} kind="request" focusAfter={focusAfter} />
    </div>
  )
}

// 参加リクエスト at the top of the board (2027-01-01). Until then a request
// showed only on the class page, where a team has no reason to go, and the
// person who asked waited.
export async function JoinRequests({ requests, focusAfter }: { requests: JoinRequest[]; focusAfter: string }) {
  if (requests.length === 0) return null
  const t = await getTranslations('pods')
  return (
    <section aria-labelledby="join-requests-heading" className="rule-card tint-hudson flex flex-col gap-3 px-5 py-5">
      <h2 id="join-requests-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
        {t('requestsHeading')}
      </h2>
      <ul className="flex flex-col">
        {requests.map((request) => (
          <li key={request.id} className="border-b border-dashed border-ink/15 py-3 first:pt-0 last:border-b-0 last:pb-0">
            <JoinRequestRow request={request} focusAfter={focusAfter} />
          </li>
        ))}
      </ul>
    </section>
  )
}
