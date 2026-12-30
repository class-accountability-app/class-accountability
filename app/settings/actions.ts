'use server'

import { revalidatePath } from 'next/cache'
import { getLocale } from 'next-intl/server'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult, type ErrorKey } from '@/lib/errors'
import { appOrigin } from '@/lib/app-origin'
import { checkAwayUntil } from '@/lib/away'
import { feedPath } from '@/lib/calendar-feed'
import { saveDisplayName } from '@/lib/save-display-name'

// Settings (13): save and stay. (The welcome screen's save is in
// app/welcome/actions.ts.)
export async function updateDisplayName(formData: FormData): Promise<ActionResult> {
  return saveDisplayName('updateDisplayName', formData)
}

// オンライン表示 (0035): whether teammates see my live dot.
export async function setOnlineSharing(on: boolean): Promise<ActionResult> {
  if (typeof on !== 'boolean') return { error: 'generic' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_online_sharing', { p_share: on })
  if (error) return { error: toErrorKey('setOnlineSharing', error) }
  return { error: null }
}

// お休みを伝える (0049): the last day of my break, or null to clear it. The
// database applies the same limits (today .. 30 days ahead, Tokyo days).
export async function setAway(until: string | null): Promise<ActionResult> {
  let value: string | null = null
  if (until !== null) {
    const checked = checkAwayUntil(until)
    if (!checked.ok) return { error: 'awayDateInvalid' }
    value = checked.value
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_away', { p_until: value })
  if (error) return { error: toErrorKey('setAway', error, { [DB_CODES.checkViolation]: 'awayDateInvalid' }) }
  // It shows on Home and on every board.
  revalidatePath('/', 'layout')
  return { error: null }
}

// 授業で使う（先生の方） (0059): the caller turns on class creation for their own
// account. The database decides who may (only the signed-in caller, for
// themselves); what they get for free is limited by the class plans (0057).
export async function becomeOrganizer(): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('become_organizer')
  if (error) return { error: toErrorKey('becomeOrganizer', error) }
  // The tab bar and the class list read can_create_classes.
  revalidatePath('/', 'layout')
  return { error: null }
}

// カレンダーに予定を表示 (0062): makes my feed, or replaces it (the old URL
// stops working). The database returns the token once and keeps only its hash.
export async function newCalendarFeed(): Promise<{ error: null; url: string } | { error: ErrorKey }> {
  const [supabase, locale, origin] = await Promise.all([createClient(), getLocale(), appOrigin()])
  const { data, error } = await supabase.rpc('new_calendar_feed', { p_locale: locale })
  if (error) return { error: toErrorKey('newCalendarFeed', error) }
  return { error: null, url: origin + feedPath(data as string) }
}

// Turns my feed off: the URL answers 404 from now on. RLS allows my row only.
export async function turnOffCalendarFeed(): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'notAllowed' }
  const { error } = await supabase.from('calendar_feeds').delete().eq('user_id', user.id)
  if (error) return { error: toErrorKey('turnOffCalendarFeed', error) }
  return { error: null }
}
