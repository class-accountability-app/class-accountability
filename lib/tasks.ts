// Project tasks: the vocabulary and the rules a task must satisfy. The database
// enforces the same rules with CHECK constraints (0022); this runs first so the
// form can answer with a specific message instead of a constraint error.

export const TASK_METRICS = ['status', 'count', 'characters'] as const
export type TaskMetric = (typeof TASK_METRICS)[number]

export const TASK_STATUSES = ['todo', 'doing', 'done'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TASK_INPUT_MODES = ['manual', 'document'] as const
export type TaskInputMode = (typeof TASK_INPUT_MODES)[number]

// Where a task's numbers come from. Only 'manual' and 'document' are built;
// 'google_docs' is reserved for phase 3 so integrations plug in without a
// schema change.
export const TASK_SOURCES = ['manual', 'document', 'google_docs'] as const
export type TaskSource = (typeof TASK_SOURCES)[number]

export function isTaskMetric(value: unknown): value is TaskMetric {
  return typeof value === 'string' && (TASK_METRICS as readonly string[]).includes(value)
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === 'string' && (TASK_STATUSES as readonly string[]).includes(value)
}

export const TITLE_MAX = 120
export const UNIT_MAX = 20

export type TaskInput = {
  title: string
  metric: TaskMetric
  unit: string // used by 'count' only
  targetAmount: number | null // used by 'count' and 'characters'
  inputMode: TaskInputMode
}

export type TaskProblem =
  | 'titleRequired'
  | 'titleTooLong'
  | 'unitRequired'
  | 'unitTooLong'
  | 'amountInvalid'
  | 'documentNeedsCharacters'

export type TaskCheck =
  | { ok: true; value: { title: string; metric: TaskMetric; unit: string | null; targetAmount: number | null; inputMode: TaskInputMode } }
  | { ok: false; problem: TaskProblem }

const length = (text: string) => [...text].length // code points, like the database's char_length

// Trims, then applies the database's rules: a status task has no goal, a count
// has a unit, characters have no unit, and writing in Study Pods counts
// characters. A goal, when given, is a positive number.
export function checkTask(input: TaskInput): TaskCheck {
  const title = input.title.trim()
  if (title === '') return { ok: false, problem: 'titleRequired' }
  if (length(title) > TITLE_MAX) return { ok: false, problem: 'titleTooLong' }
  if (input.inputMode === 'document' && input.metric !== 'characters') {
    return { ok: false, problem: 'documentNeedsCharacters' }
  }

  let unit: string | null = null
  if (input.metric === 'count') {
    unit = input.unit.trim()
    if (unit === '') return { ok: false, problem: 'unitRequired' }
    if (length(unit) > UNIT_MAX) return { ok: false, problem: 'unitTooLong' }
  }

  let targetAmount: number | null = null
  if (input.metric !== 'status' && input.targetAmount !== null) {
    if (!Number.isFinite(input.targetAmount) || input.targetAmount <= 0) {
      return { ok: false, problem: 'amountInvalid' }
    }
    targetAmount = input.targetAmount
  }

  return { ok: true, value: { title, metric: input.metric, unit, targetAmount, inputMode: input.inputMode } }
}

// Logging by hand: the chips that add to the amount field. A count goes up a
// few at a time (slides, interviews), characters by hundreds.
export const TASK_CHIPS: Record<Exclude<TaskMetric, 'status'>, readonly number[]> = {
  count: [1, 2, 5],
  characters: [100, 300, 500],
}

// What a student typed as a goal or a logged amount: a positive whole number,
// or null. NFKC turns full-width digits into plain ones and "2,400" is fine,
// the same rules as the ＋記録 sheet (lib/quick-log.ts).
export function parseWholeAmount(raw: string): number | null {
  const text = raw.normalize('NFKC').trim().replace(/[,\s]/g, '')
  if (!/^\d+$/.test(text)) return null
  const value = Number(text)
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

// The status of a counted task after its numbers were corrected: an entry
// changed or removed, or the goal moved. The database finishes a task when an
// entry reaches the goal (0054, 0069) but never reopens one, so a typo (1000
// for 10) would leave a task done for good. Only crossing the goal changes
// anything: a task someone marked done below its goal stays done.
export function statusAfterCorrection(
  status: TaskStatus,
  before: { total: number; target: number | null },
  after: { total: number; target: number | null }
): TaskStatus {
  const reached = (x: { total: number; target: number | null }) => x.target !== null && x.total >= x.target
  if (!reached(before) && reached(after)) return 'done'
  if (status === 'done' && reached(before) && !reached(after)) return 'doing'
  return status
}

// A due day from a form: '' means none; anything else must be a real
// 'YYYY-MM-DD' day (undefined = not one).
export function parseDueDay(raw: string): string | null | undefined {
  const text = raw.trim()
  if (text === '') return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return undefined
  const day = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text ? text : undefined
}
