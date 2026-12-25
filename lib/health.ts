// What /api/health answers. Anyone can open it and the alert's issue is
// public, so it holds only fixed names and ok / failing: never a number, an
// error message or anything about a class or a person.
export type HealthState = 'ok' | 'failing'
export type HealthReport = { status: HealthState; checks: Record<string, HealthState> }

// What system_health() (0068) answers, one true or false each.
export const BACKGROUND_CHECKS = ['jobs', 'functions', 'google', 'push'] as const

// Its answer as results for healthReport(). Before 0068 is applied the
// function isn't there (PGRST202) and there is nothing to report; any other
// error means we can't tell, which is a problem of its own.
export function backgroundResults(data: unknown, error: { code?: string } | null): Record<string, boolean> {
  if (error?.code === 'PGRST202') return {}
  if (error || typeof data !== 'object' || data === null) return { background: false }
  const answer = data as Record<string, unknown>
  return Object.fromEntries(BACKGROUND_CHECKS.map((name) => [name, answer[name] === true]))
}

export function healthReport(results: Record<string, boolean>): HealthReport {
  const checks = Object.fromEntries(
    Object.entries(results).map(([name, ok]): [string, HealthState] => [name, ok ? 'ok' : 'failing'])
  )
  // Nothing checked is not the same as everything working.
  const states = Object.values(checks)
  return { status: states.length > 0 && states.every((s) => s === 'ok') ? 'ok' : 'failing', checks }
}
