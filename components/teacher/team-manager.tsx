'use client'

import { useId, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { TEAM_NAME_MAX, groupRoster, splitPreview, type RosterRow, type RosterTeam } from '@/lib/organizer'
import { TEAM_SIZE_DEFAULT, autoSplitSizes, isTeamFull } from '@/lib/team-size'
import { trySend } from '@/lib/try-send'
import { Fold } from '@/components/fold'
import { FoldChevron } from '@/components/fold-chevron'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { useTeacherActions } from '@/components/teacher/teacher-actions'

const control = 'h-11 rounded-lg border border-outline bg-surface px-2.5 text-base text-ink'
// A move menu value that means "swap with this student" instead of a team id.
const SWAP = 'swap:'
// More students without a team than this (a class that has just joined): the
// automatic split comes first and the names are folded. Forty names were pages
// of scrolling on a phone, with that button below them. With only a few, they
// are mostly put into a team by hand, so that comes first.
const MANY = 8

// チームの管理 (0036, item G): the organizer sees every student by name and
// team, makes a team from students without one, puts one straight into an
// existing team, splits them automatically, renames teams, moves a student
// (or takes them out of a team) and swaps two students between teams (0039). Names and
// teams only: no numbers, tasks or text.
export function TeamManager({
  classId,
  roster,
  limit = TEAM_SIZE_DEFAULT,
}: {
  classId: string
  roster: RosterRow[]
  // The class's team size limit (0053).
  limit?: number
}) {
  const t = useTranslations('organizer')
  const tCommon = useTranslations('common')
  const id = useId()
  const { autoSplit, createTeam, moveStudent, renameTeam, swapStudents, refresh } = useTeacherActions()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const [picked, setPicked] = useState<Set<string>>(() => new Set())
  const [newName, setNewName] = useState('')
  const [size, setSize] = useState<number>(Math.min(4, limit))
  const { unassigned, teams } = groupRoster(roster)

  function run(action: () => Promise<{ error: ErrorKey | null }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const result = await trySend(action())
      if (result.error) {
        setError(result.error)
        return
      }
      after?.()
      refresh()
    })
  }

  const teamLabel = (team: RosterTeam) => team.name ?? t('teamNo', { n: team.teamNo })
  const preview = splitPreview(unassigned.length, size)
  const many = unassigned.length > MANY

  // By hand: pick students for a new team, or put one straight into a team.
  const byHand = (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] leading-[1.7] text-muted">{t('unassignedHint')}</p>
      <fieldset className="flex flex-col gap-1">
        <legend className="sr-only">{t('pickLegend')}</legend>
        {unassigned.map((s) => (
          <div key={s.user_id} className="flex min-h-11 items-center justify-between gap-2">
            <label className="flex min-h-11 min-w-0 items-center gap-2.5 text-[15px] text-ink [overflow-wrap:anywhere]">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0"
                checked={picked.has(s.user_id)}
                onChange={(e) =>
                  setPicked((cur) => {
                    const next = new Set(cur)
                    if (e.target.checked) next.add(s.user_id)
                    else next.delete(s.user_id)
                    return next
                  })
                }
              />
              {s.display_name}
            </label>
            {/* Straight into an existing team (place_student keeps the cap of 6). */}
            {teams.length > 0 && (
              <>
                <label className="sr-only" htmlFor={`${id}-place-${s.user_id}`}>
                  {t('placeLabel', { name: s.display_name })}
                </label>
                <select
                  id={`${id}-place-${s.user_id}`}
                  value=""
                  disabled={isPending}
                  onChange={(e) => {
                    const to = e.target.value
                    if (!to) return
                    run(() => moveStudent(classId, s.user_id, to), () =>
                      setPicked((cur) => {
                        const next = new Set(cur)
                        next.delete(s.user_id)
                        return next
                      })
                    )
                  }}
                  className={`${control} max-w-[11rem]`}
                >
                  <option value="">{t('placeIn')}</option>
                  {teams.map((team) => (
                    <option key={team.podId} value={team.podId} disabled={isTeamFull(team.members.length, limit)}>
                      {isTeamFull(team.members.length, limit) ? t('teamFull', { team: teamLabel(team) }) : teamLabel(team)}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        ))}
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-name`} className="text-sm font-semibold text-ink">
          {t('newTeamName')}
        </label>
        <input
          id={`${id}-name`}
          value={newName}
          maxLength={TEAM_NAME_MAX}
          onChange={(e) => setNewName(e.target.value)}
          className={control}
        />
      </div>
      <button
        type="button"
        disabled={isPending || picked.size === 0}
        className={`${primaryButtonClass} self-start`}
        onClick={() =>
          run(
            () => createTeam(classId, newName, [...picked]),
            () => {
              setPicked(new Set())
              setNewName('')
            }
          )
        }
      >
        {isPending ? tCommon('working') : t('makeTeam', { count: picked.size })}
      </button>
    </div>
  )
  const auto = (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-size`} className="text-sm font-semibold text-ink">
        {t('autoSplitLabel')}
      </label>
      <div className="flex flex-wrap items-center gap-2.5">
        <select id={`${id}-size`} value={size} onChange={(e) => setSize(Number(e.target.value))} className={control}>
          {autoSplitSizes(limit).map((n) => (
            <option key={n} value={n}>
              {t('sizeOption', { count: n })}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={isPending}
          className={secondaryButtonClass}
          onClick={() => run(() => autoSplit(classId, size))}
        >
          {t('autoSplit', { count: unassigned.length })}
        </button>
      </div>
      <p className="text-[13px] text-muted">{t('autoSplitPreview', { teams: preview.length, sizes: preview.join('・') })}</p>
    </div>
  )

  return (
    <section aria-labelledby={`${id}-heading`} className="flex w-full flex-col gap-4">
      <div>
        <h2 id={`${id}-heading`} className="font-heading text-xl font-bold text-ink">
          {t('heading')}
        </h2>
        <p className="text-[13px] leading-[1.7] text-muted">{t('why', { students: roster.length, teams: teams.length })}</p>
      </div>
      <FormError error={error} />

      <div className="flex flex-col gap-3 rule-card px-5 py-5">
        <h3 className="text-[15px] font-semibold text-ink">{t('unassignedHeading', { count: unassigned.length })}</h3>
        {unassigned.length === 0 ? (
          <p className="text-[13px] text-muted">{t('unassignedNone')}</p>
        ) : (
          <>
            {many ? auto : byHand}
            <div className="border-t border-dashed border-border pt-2">
              {many ? <Fold label={t('byHand', { count: unassigned.length })}>{byHand}</Fold> : auto}
            </div>
          </>
        )}
      </div>

      {teams.length > 0 && <p className="text-[13px] leading-[1.7] text-muted">{t('moveHint')}</p>}
      {teams.map((team) => (
        <TeamCard
          key={team.podId}
          team={team}
          label={teamLabel(team)}
          teams={teams}
          teamLabel={teamLabel}
          limit={limit}
          pending={isPending}
          onRename={(name) => run(() => renameTeam(classId, team.podId, name))}
          onMove={(userId, to) => run(() => moveStudent(classId, userId, to))}
          onSwap={(userId, other) => run(() => swapStudents(classId, userId, other))}
        />
      ))}
    </section>
  )
}

function TeamCard({
  team,
  label,
  teams,
  teamLabel,
  limit,
  pending,
  onRename,
  onMove,
  onSwap,
}: {
  team: RosterTeam
  label: string
  teams: RosterTeam[]
  teamLabel: (t: RosterTeam) => string
  limit: number
  pending: boolean
  onRename: (name: string) => void
  onMove: (userId: string, to: string | null) => void
  onSwap: (userId: string, otherUserId: string) => void
}) {
  const t = useTranslations('organizer')
  const tCommon = useTranslations('common')
  const id = useId()
  const [name, setName] = useState(team.name ?? '')

  return (
    // Folded, with the names in sight: a class of ten teams was a very long page
    // on a phone, and a teacher looks for a student by name. It stays as it is
    // while the list behind it is saved and read again.
    <details className="rule-card group px-5 py-3">
      <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[1fr_auto_auto] content-center items-center gap-x-3 [&::-webkit-details-marker]:hidden">
        <h3 className="min-w-0 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{label}</h3>
        <span className="font-meta text-xs text-muted">{t('memberCount', { count: team.members.length })}</span>
        <FoldChevron />
        {team.members.length > 0 && (
          <span className="col-span-2 min-w-0 text-[13px] leading-[1.7] text-muted [overflow-wrap:anywhere] group-open:hidden">
            {team.members.map((m) => m.display_name).join(tCommon('listSeparator'))}
          </span>
        )}
      </summary>
      <div className="flex flex-col gap-2.5 pt-2.5 pb-2">
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-rename`} className="text-xs text-muted">
            {t('teamName')}
          </label>
          <input
            id={`${id}-rename`}
            value={name}
            maxLength={TEAM_NAME_MAX}
            placeholder={t('teamNo', { n: team.teamNo })}
            onChange={(e) => setName(e.target.value)}
            className={`${control} w-full`}
          />
        </div>
        <button
          type="button"
          disabled={pending || name.trim() === (team.name ?? '')}
          onClick={() => onRename(name)}
          className={secondaryButtonClass}
        >
          {t('save')}
        </button>
      </div>
      <ul className="flex flex-col">
        {team.members.map((m) => (
          <li key={m.user_id} className="flex min-h-11 items-center justify-between gap-2 border-t border-dashed border-border py-1">
            <span className="text-[15px] text-ink [overflow-wrap:anywhere]">{m.display_name}</span>
            <label className="sr-only" htmlFor={`${id}-${m.user_id}`}>
              {t('moveLabel', { name: m.display_name })}
            </label>
            <select
              id={`${id}-${m.user_id}`}
              value={team.podId}
              disabled={pending}
              onChange={(e) => {
                const value = e.target.value
                if (value.startsWith(SWAP)) onSwap(m.user_id, value.slice(SWAP.length))
                else onMove(m.user_id, value === '' ? null : value)
              }}
              className={`${control} max-w-[11rem]`}
            >
              {teams.map((other) => (
                <option key={other.podId} value={other.podId} disabled={other.podId !== team.podId && isTeamFull(other.members.length, limit)}>
                  {other.podId === team.podId
                    ? t('stayIn', { team: teamLabel(other) })
                    : isTeamFull(other.members.length, limit)
                      ? t('teamFull', { team: teamLabel(other) })
                      : t('moveTo', { team: teamLabel(other) })}
                </option>
              ))}
              <option value="">{t('removeFromTeam')}</option>
              {/* 入れ替える (0039): change places with someone in another team. */}
              {teams
                .filter((other) => other.podId !== team.podId)
                .map((other) => (
                  <optgroup key={other.podId} label={t('swapWith', { team: teamLabel(other) })}>
                    {other.members.map((o) => (
                      <option key={o.user_id} value={`${SWAP}${o.user_id}`}>
                        {t('swapOption', { name: o.display_name })}
                      </option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </li>
        ))}
      </ul>
      </div>
    </details>
  )
}
