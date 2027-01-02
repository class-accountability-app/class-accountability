import type messages from '@/messages/ja.json'

// Server actions return one of these keys, never a raw message. The client
// looks the key up in messages/*.json under "errors".
export type ErrorKey = keyof (typeof messages)['errors']

export type ActionResult = { error: ErrorKey | null }

type RawError = { code?: string; message?: string; status?: number } | null | undefined

const PG_UNIQUE_VIOLATION = '23505'
const PG_FOREIGN_KEY_VIOLATION = '23503'
const PG_INSUFFICIENT_PRIVILEGE = '42501'
const PG_CHECK_VIOLATION = '23514'
// Raised by the enforce_nudge_limit trigger (0011_display_name_and_nudge_limit.sql).
const NUDGE_LIMIT = 'SP001'
// Raised by the one_pod_per_class trigger (0012_class_links_and_one_pod.sql).
const ONE_POD_PER_CLASS = 'SP002'
// Raised by create_pod and the pod-member trigger (0015_class_organizers.sql):
// a class's organizer can't be in its pods.
const ORGANIZER_NO_POD = 'SP003'
// Raised by delete_my_account (0016_leave_pod_delete_account.sql): the
// organizer of a class that still has students can't delete their account.
const ORGANIZER_HAS_STUDENTS = 'SP004'
// Raised by save_document and keep_document_version (0019_documents.sql):
// over 100,000 characters or 1 MB of JSON.
const DOCUMENT_TOO_LONG = 'SP005'
// Raised by keep_target_input_mode (0019): a target with logs can't become a
// document, and a document with text can't go back.
const DOCUMENT_MODE_LOCKED = 'SP006'
// Raised by guard_document_progress (0019): ＋記録 on a document target.
const DOCUMENT_TARGET_NO_LOG = 'SP007'
// Raised by submit_checkin (0022_group_projects.sql): already checked in this round.
const CHECKIN_ALREADY = 'SP008'
// Raised by check_task_owner (0022): a task's owner must be in the project's pod.
const TASK_OWNER_NOT_IN_POD = 'SP009'
// Raised by link_task_source (0023_google_sources.sql): Google isn't connected.
const GOOGLE_NOT_CONNECTED = 'SP010'
// Raised by link_task_source and keep_task_source (0023): the file doesn't fit
// the task (Doc needs characters, Slides a count), or a linked task's measure
// was changed.
const TASK_SOURCE_MISMATCH = 'SP011'
// Raised by confirm_meeting_poll / cancel_meeting_poll (0024_meeting_polls.sql):
// the poll is no longer open.
const POLL_CLOSED = 'SP012'
// Raised by create_meeting_poll (0024): times must be 2–8, distinct, in the future.
const POLL_TIMES_INVALID = 'SP013'
// Raised by join_pod_by_code (0028) and the organizer's team tools (0036): the
// team is at its class's size limit (6 until 0053 let the organizer set 2–10).
const TEAM_FULL = 'SP014'
// Raised by join_pod_by_code (0028): no active team has this code.
const TEAM_CODE_UNKNOWN = 'SP015'
// Raised by guard_finished_project (0033_project_lifecycle.sql): the project is
// finished, so it can't change any more. Means the same everywhere.
const PROJECT_FINISHED = 'SP016'
// Raised by organizer_create_team / organizer_auto_split (0036): a team needs
// at least one student, and auto-split takes a size from 2 to the class's limit (0053).
const TEAM_SETUP_INVALID = 'SP017'
// Raised in 0038_planning_tools.sql: a task can't wait on a task in another
// project or on one that (through others) waits on it; a class has at most 20
// milestones. Call sites give it the right key for their context.
const PLANNING_INVALID = 'SP018'
// Raised by check_project_link_limit (0043_team_links.sql): a project has at
// most 10 pinned links.
const TEAM_LINKS_FULL = 'SP019'
// Raised by add_class_project (0045_class_project_list.sql): a class lists at
// most 10 projects.
const CLASS_PROJECTS_FULL = 'SP020'
// Raised by join_class_by_code and join_pod_by_code (0057_class_plans.sql): the
// class has no plan this semester, so it takes no new students.
const CLASS_NEEDS_PLAN = 'SP021'
// Raised by use_free_class (0057): this semester's free class is already used.
const FREE_CLASS_USED = 'SP022'
// Raised by class_memberships_refuse_closed (0064_leave_and_fix_class.sql):
// the class is closed and takes no new students, whatever the way in.
const CLASS_CLOSED = 'SP023'
// Raised by delete_class (0064): it still has students, or a paid plan.
const CLASS_NOT_DELETABLE = 'SP024'
// Raised by the daily limits (0070_limits.sql): 5 polls and 200 entries per
// person, 10 announcements per class, 10 new classes per teacher. Call sites
// give it the right key for what was being made.
const DAILY_LIMIT = 'SP025'
// Raised by limit_project_tasks (0070): a project has at most 100 tasks.
const PROJECT_TASKS_FULL = 'SP026'
// Raised by limit_team_projects (0071_project_limit.sql): a team runs at most
// 20 projects of its own at once.
const TEAM_PROJECTS_FULL = 'SP027'
// Raised by 0072_account_types.sql: a teacher's account can't join a class as
// a student (class_memberships_student_only, register_as_student) ...
const TEACHER_CANNOT_JOIN = 'SP028'
// ... and a student's can't become a teacher's (become_organizer).
const STUDENT_CANNOT_TEACH = 'SP029'
// Raised by start_project (0078): the team has more projects going on than the
// page showed, because a teammate has just started one.
const PROJECT_JUST_STARTED = 'SP030'

export const DB_CODES = {
  uniqueViolation: PG_UNIQUE_VIOLATION,
  foreignKeyViolation: PG_FOREIGN_KEY_VIOLATION,
  insufficientPrivilege: PG_INSUFFICIENT_PRIVILEGE,
  checkViolation: PG_CHECK_VIOLATION,
  nudgeLimit: NUDGE_LIMIT,
  onePodPerClass: ONE_POD_PER_CLASS,
  organizerNoPod: ORGANIZER_NO_POD,
  organizerHasStudents: ORGANIZER_HAS_STUDENTS,
  documentTooLong: DOCUMENT_TOO_LONG,
  documentModeLocked: DOCUMENT_MODE_LOCKED,
  documentTargetNoLog: DOCUMENT_TARGET_NO_LOG,
  checkinAlready: CHECKIN_ALREADY,
  taskOwnerNotInPod: TASK_OWNER_NOT_IN_POD,
  googleNotConnected: GOOGLE_NOT_CONNECTED,
  taskSourceMismatch: TASK_SOURCE_MISMATCH,
  pollClosed: POLL_CLOSED,
  pollTimesInvalid: POLL_TIMES_INVALID,
  teamFull: TEAM_FULL,
  teamCodeUnknown: TEAM_CODE_UNKNOWN,
  projectFinished: PROJECT_FINISHED,
  teamSetupInvalid: TEAM_SETUP_INVALID,
  planningInvalid: PLANNING_INVALID,
  teamLinksFull: TEAM_LINKS_FULL,
  classProjectsFull: CLASS_PROJECTS_FULL,
  classNeedsPlan: CLASS_NEEDS_PLAN,
  freeClassUsed: FREE_CLASS_USED,
  classClosed: CLASS_CLOSED,
  classNotDeletable: CLASS_NOT_DELETABLE,
  dailyLimit: DAILY_LIMIT,
  projectTasksFull: PROJECT_TASKS_FULL,
  teamProjectsFull: TEAM_PROJECTS_FULL,
  teacherCannotJoin: TEACHER_CANNOT_JOIN,
  studentCannotTeach: STUDENT_CANNOT_TEACH,
  projectJustStarted: PROJECT_JUST_STARTED,
} as const

const EMAIL_PATTERN = /[^\s"'<>(),;:]+@[^\s"'<>(),;:]+/g

// Some auth errors echo the address back ("Email address "x@y" is invalid").
// Logs keep the code and message for debugging but never the address.
export function redactEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, '[email]')
}

export function logServerError(context: string, error: RawError): void {
  console.error(
    `[${context}] code=${error?.code ?? 'none'} message=${redactEmails(error?.message ?? 'none')}`
  )
}

// The signup trigger (0002_email_domain.sql) raises "Signup is limited to
// andrew.ac.jp email addresses." Supabase Auth usually swallows that and
// reports "Database error saving new user" instead; the domain trigger is the
// only thing in signup that is expected to fail, so both mean "wrong domain".
export function isEmailDomainError(error: RawError): boolean {
  const message = error?.message?.toLowerCase() ?? ''
  return message.includes('signup is limited to') || message.includes('database error saving new user')
}

const RATE_LIMIT_CODES = new Set([
  'over_email_send_rate_limit',
  'over_request_rate_limit',
  'over_sms_send_rate_limit',
])

// Supabase uses one code for two email limits: the wait of 60 seconds between
// two emails to one address ("… you can only request this after 42 seconds"),
// and the project's emails per hour ("email rate limit exceeded").
const JUST_SENT = /only request this|after \d+ seconds?/i

// What a limit means while someone logs in. The usual one is per IP address
// (30 requests in 5 minutes): students on one campus Wi-Fi share an address,
// so a student who tried once can meet it. null when the error is no limit.
function loginLimitKey(error: RawError): ErrorKey | null {
  if (error?.code === 'over_email_send_rate_limit') {
    return JUST_SENT.test(error.message ?? '') ? 'resendTooSoon' : 'loginEmailDown'
  }
  if (errorKeyFor(error) === 'rateLimited') return 'networkBusy'
  return null
}

// The friendly message key for an error. Pure, so the browser can use it too
// (login calls Supabase Auth from the client; Supabase's auth logs keep the
// raw error there). `byCode` lets a call site give a code a specific meaning
// in context (e.g. a unique violation on class_memberships = "already joined").
export function errorKeyFor(
  error: RawError,
  byCode: Partial<Record<string, ErrorKey>> = {}
): ErrorKey {
  const code = error?.code
  if (code && byCode[code]) return byCode[code]
  if (code === PROJECT_FINISHED) return 'projectFinished'
  if (code === CLASS_CLOSED) return 'classClosed'
  if (code === PROJECT_TASKS_FULL) return 'projectTasksFull'
  if (code === TEAM_PROJECTS_FULL) return 'teamProjectsFull'
  if (code === TEACHER_CANNOT_JOIN) return 'teacherCannotJoin'
  if (code === STUDENT_CANNOT_TEACH) return 'studentCannotTeach'
  if (code === PROJECT_JUST_STARTED) return 'projectJustStarted'
  if (isEmailDomainError(error)) return 'emailDomain'
  if (code === 'email_address_invalid') return 'emailInvalid'
  // The bot check on the login page (lib/bot-check.ts) gave no valid token.
  if (code === 'captcha_failed') return 'botCheckFailed'
  if ((code && RATE_LIMIT_CODES.has(code)) || error?.status === 429) return 'rateLimited'
  if (code === PG_INSUFFICIENT_PRIVILEGE) return 'notAllowed'
  return 'generic'
}

// Mirrors allowed_domain in the signup trigger (0031, 0056). The trigger
// refuses other domains only while the university-only switch is on (0056).
export const UNIVERSITY_EMAIL_DOMAIN = 'andrew.ac.jp'

// supabase-js turns every HTTP 500 from Auth into an AuthRetryableFetchError
// without reading the body, so in the browser the trigger's message never
// arrives. The trigger is the only expected 500 and fires only for other
// domains, so a 500 for a non-university address means "wrong domain". We
// only interpret a failure here; we never block an address before sending,
// so an older account on another domain can still sign in. While sign-up is
// open to any address (`universityOnly` false), nothing refuses a domain, so
// such a failure is a plain error, never "wrong domain". A 5xx also comes when
// the mail service refuses to send (Resend's free plan: 100 emails a day), so
// what is left says that no email can be sent now. The first send and a resend
// share this.
export function loginErrorKeyFor(error: RawError, email: string, universityOnly = true): ErrorKey {
  const limit = loginLimitKey(error)
  if (limit) return limit
  const key = errorKeyFor(error)
  const serverFailed = (error?.status ?? 0) >= 500
  if (universityOnly) {
    if (key === 'emailDomain') return key
    const domain = email.trim().toLowerCase().split('@').pop()
    if (key === 'generic' && error?.status === 500 && domain !== UNIVERSITY_EMAIL_DOMAIN) {
      return 'emailDomain'
    }
  }
  if (key === 'generic' || key === 'emailDomain') return serverFailed ? 'loginEmailDown' : 'generic'
  return key
}

// verifyOtp with the 6-digit code. Supabase answers a wrong code and an
// expired one with the same otp_expired ("Token has expired or is invalid"),
// so the two share one message that covers both.
export function codeErrorKeyFor(error: RawError): ErrorKey {
  if (error?.code === 'otp_expired') return 'codeInvalid'
  return loginLimitKey(error) ?? errorKeyFor(error)
}

// The email button (/auth/confirm). "expired" shows screen 15: the token is
// past its hour, already used (by the code or the button, they share one
// token) or not a token at all. A rate limit, a network failure (status 0) or
// a Supabase outage (5xx) keeps screen 14 with a message, so pressing again
// can still work.
export function confirmOutcomeFor(error: RawError): 'expired' | ErrorKey {
  const limit = loginLimitKey(error)
  if (limit) return limit
  const status = error?.status ?? 0
  if (status === 0 || status >= 500) return 'generic'
  return 'expired'
}

// Server actions: log the raw error (code + message) for Vercel, then map it.
export function toErrorKey(
  context: string,
  error: RawError,
  byCode: Partial<Record<string, ErrorKey>> = {}
): ErrorKey {
  logServerError(context, error)
  return errorKeyFor(error, byCode)
}
