const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Whether something from outside (a cookie, an address, a form) is an id. The
// database answers anything else with an error.
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value)
}
