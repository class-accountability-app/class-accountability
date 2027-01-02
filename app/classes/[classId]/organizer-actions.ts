'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult } from '@/lib/errors'
import { requestId } from '@/lib/sent-once'
import { visibleText } from '@/lib/visible-text'
import { ANNOUNCEMENT_MAX, TEAM_NAME_MAX, isLastInTeam, type RosterRow } from '@/lib/organizer'
import { isAutoSplitSize, isTeamSizeLimit } from '@/lib/team-size'
import { loadTeamLimit } from './team-limit'
import { isMilestoneInput } from '@/lib/planning'
import { loadClassPlan } from './class-plan'
import { appOrigin } from '@/lib/app-origin'
import { CONTACT_EMAIL } from '@/lib/contact'
import { formatFullDate } from '@/lib/date'
import type { Locale } from '@/i18n/config'
import {
  STRIPE_CHECKOUT_URL,
  cardPaymentsEnabled,
  checkoutIdempotencyKey,
  checkoutParams,
  checkoutUrlFrom,
} from '@/lib/stripe-checkout'

// The organizer's team tools (0036). The database checks that the caller is
// this class's organizer and keeps every team rule (students only, one team
// per class, at most the class's team size limit, 0053); these only turn
// common mistakes into clear messages.

const TEAM_ERRORS = {
  [DB_CODES.teamFull]: 'podFull',
  [DB_CODES.onePodPerClass]: 'alreadyInPod',
  [DB_CODES.organizerNoPod]: 'organizerNoPod',
  [DB_CODES.teamSetupInvalid]: 'teamSetupInvalid',
  [DB_CODES.insufficientPrivilege]: 'notAllowed',
} as const

function refresh(classId: string) {
  revalidatePath(`/classes/${classId}`)
  revalidatePath(`/classes/${classId}/project`)
}

const nameOk = (name: string) => [...name.trim()].length <= TEAM_NAME_MAX

export async function createTeam(classId: string, name: string, memberIds: string[]): Promise<ActionResult> {
  if (memberIds.length === 0) return { error: 'teamSetupInvalid' }
  if (!nameOk(name)) return { error: 'teamNameTooLong' }
  const supabase = await createClient()
  if (memberIds.length > (await loadTeamLimit(supabase, classId))) return { error: 'podFull' }
  const { error } = await supabase.rpc('organizer_create_team', {
    p_class: classId,
    p_name: visibleText(name) || null,
    p_members: memberIds,
  })
  if (error) return { error: toErrorKey('createTeam', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}

// `alone`: the question said that the team goes too, because this student is
// the last one in it. A teammate may have left since the page was opened, so
// that is looked at again: nobody's project goes without the teacher knowing.
export async function moveStudent(classId: string, userId: string, toPod: string | null, alone: boolean): Promise<ActionResult> {
  const supabase = await createClient()
  if (!alone) {
    const { data: roster } = await supabase.rpc('class_roster', { p_class: classId })
    if (isLastInTeam((roster as RosterRow[] | null) ?? [], userId)) {
      refresh(classId)
      return { error: 'teamOfOne' }
    }
  }
  const { error } = await supabase.rpc('organizer_move_student', { p_class: classId, p_user: userId, p_to: toPod })
  if (error) return { error: toErrorKey('moveStudent', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}

export async function autoSplit(classId: string, size: number): Promise<ActionResult> {
  const supabase = await createClient()
  if (!isAutoSplitSize(size, await loadTeamLimit(supabase, classId))) return { error: 'teamSetupInvalid' }
  const { error } = await supabase.rpc('organizer_auto_split', { p_class: classId, p_size: size })
  if (error) return { error: toErrorKey('autoSplit', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}

// チームの人数の上限 (0053): 2–10 for the whole class. Lowering it removes
// nobody; a team over the new limit just takes no one new.
export async function setTeamSizeLimit(classId: string, limit: number): Promise<ActionResult> {
  if (!isTeamSizeLimit(limit)) return { error: 'teamSizeInvalid' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_team_size_limit', { p_class: classId, p_limit: limit })
  if (error) {
    return {
      error: toErrorKey('setTeamSizeLimit', error, {
        [DB_CODES.teamSetupInvalid]: 'teamSizeInvalid',
        [DB_CODES.insufficientPrivilege]: 'notAllowed',
      }),
    }
  }
  refresh(classId)
  revalidatePath('/classes')
  return { error: null }
}

// このクラスを無料クラスにする (0057): this semester's free class goes on this
// class. The database checks the organizer and that the free class is unused.
export async function chooseFreeClass(classId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('use_free_class', { p_class: classId })
  if (error) {
    return {
      error: toErrorKey('chooseFreeClass', error, {
        [DB_CODES.freeClassUsed]: 'freeClassUsed',
        [DB_CODES.insufficientPrivilege]: 'notAllowed',
      }),
    }
  }
  refresh(classId)
  return { error: null }
}

// カードで支払う (0058): a Stripe Checkout page for this class and semester.
// Only the class's organizer, and only while the class has no plan. The
// payment itself is recorded by the stripe-webhook Edge Function, never here.
export async function startCardPayment(classId: string): Promise<ActionResult> {
  const secret = process.env.STRIPE_SECRET_KEY
  if (!cardPaymentsEnabled() || !secret) return { error: 'paymentUnavailable' }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  // class_plan_status returns a row only to the class's organizer.
  const plan = await loadClassPlan(supabase, classId)
  if (!plan) return { error: 'notAllowed' }
  if (plan.kind !== null) return { error: 'alreadyCovered' }

  const { data: cls } = await supabase.from('classes').select('name').eq('id', classId).maybeSingle()
  if (!cls) return { error: 'notAllowed' }

  const locale = (await getLocale()) as Locale
  const t = await getTranslations('classPlan')
  const term = `${formatFullDate(plan.term_start, locale)} – ${formatFullDate(plan.term_end, locale)}`
  const params = checkoutParams({
    origin: await appOrigin(),
    classId,
    termStart: plan.term_start,
    productName: t('productName', { name: cls.name, term }),
    locale: locale === 'en' ? 'en' : 'ja',
    note: t('checkoutNote', { email: CONTACT_EMAIL }),
  })

  let url: string | null = null
  try {
    const response = await fetch(STRIPE_CHECKOUT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': checkoutIdempotencyKey(user.id, params),
      },
      body: params,
      cache: 'no-store',
    })
    if (!response.ok) {
      // Stripe's error type only: its message can echo what was sent.
      const body = (await response.json().catch(() => null)) as { error?: { type?: string } } | null
      console.error(`[startCardPayment] stripe status=${response.status} type=${body?.error?.type ?? 'none'}`)
      return { error: 'paymentUnavailable' }
    }
    url = checkoutUrlFrom(await response.json())
  } catch (e) {
    console.error(`[startCardPayment] stripe unreachable error=${(e as Error).name}`)
    return { error: 'paymentUnavailable' }
  }
  if (!url) return { error: 'paymentUnavailable' }
  // Outside the try: redirect() works by throwing.
  redirect(url)
}

export async function renameTeam(classId: string, podId: string, name: string): Promise<ActionResult> {
  if (!nameOk(name)) return { error: 'teamNameTooLong' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('rename_team', { p_pod: podId, p_name: visibleText(name) })
  if (error) return { error: toErrorKey('renameTeam', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}

// `requested`: the same id for a second try (lib/sent-once.ts), so nobody in the
// class gets it twice.
export async function postAnnouncement(classId: string, body: string, requested?: string): Promise<ActionResult> {
  const text = visibleText(body)
  if (!text) return { error: 'announcementRequired' }
  if ([...text].length > ANNOUNCEMENT_MAX) return { error: 'announcementTooLong' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('post_class_announcement', {
    p_class: classId,
    p_body: text,
    p_id: requestId(requested) ?? null,
  })
  if (error) return { error: toErrorKey('postAnnouncement', error, { ...TEAM_ERRORS, [DB_CODES.dailyLimit]: 'announcementDailyLimit' }) }
  refresh(classId)
  return { error: null }
}

export async function deleteAnnouncement(classId: string, id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_class_announcement', { p_id: id })
  if (error) return { error: toErrorKey('deleteAnnouncement', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}

// 目安 (0038): the organizer's checkpoints for every team in the class.
export async function addMilestone(classId: string, title: string, due: string, percent: number): Promise<ActionResult> {
  if (!isMilestoneInput(title, due, percent)) return { error: 'milestoneInvalid' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('add_class_milestone', {
    p_class: classId,
    p_title: visibleText(title),
    p_due: due,
    p_percent: percent,
  })
  if (error) return { error: toErrorKey('addMilestone', error, { [DB_CODES.planningInvalid]: 'milestoneLimit', [DB_CODES.insufficientPrivilege]: 'notAllowed' }) }
  refresh(classId)
  return { error: null }
}

export async function deleteMilestone(classId: string, id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_class_milestone', { p_id: id })
  if (error) return { error: toErrorKey('deleteMilestone', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}

// 入れ替える (0039): two students in different teams change places in one
// step, so it works between full teams too.
export async function swapStudents(classId: string, a: string, b: string): Promise<ActionResult> {
  if (a === b) return { error: 'teamSetupInvalid' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('organizer_swap_students', { p_class: classId, p_a: a, p_b: b })
  if (error) return { error: toErrorKey('swapStudents', error, TEAM_ERRORS) }
  refresh(classId)
  return { error: null }
}
