// What /api/health answers. Anyone can open it and the alert's issue is
// public, so it holds only fixed names and ok / failing: never a number, an
// error message or anything about a class or a person.
export type HealthState = 'ok' | 'failing'
export type HealthReport = { status: HealthState; checks: Record<string, HealthState> }

export function healthReport(results: Record<string, boolean>): HealthReport {
  const checks = Object.fromEntries(
    Object.entries(results).map(([name, ok]): [string, HealthState] => [name, ok ? 'ok' : 'failing'])
  )
  // Nothing checked is not the same as everything working.
  const states = Object.values(checks)
  return { status: states.length > 0 && states.every((s) => s === 'ok') ? 'ok' : 'failing', checks }
}
