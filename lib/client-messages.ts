type Messages = Record<string, unknown>

// The groups of messages only the server writes into a page. The browser used
// to get all of them with every first page: the whole privacy policy, the
// terms, the landing page and the price list, about a third of the app's text
// (2027-01-02). lib/client-messages.test.ts follows every import from a
// 'use client' file and fails when one of these is used in the browser after all.
export const SERVER_ONLY = [
  'calendarFeed',
  'classes',
  'firstRun',
  'landing',
  'legal',
  'metadata',
  'myData',
  'nextStep',
  'notFound',
  'pageTitles',
  'pricing',
  'privacy',
  'push',
  'teacherAnnouncements',
  'terms',
  'timeline',
] as const

// Used in the browser by the teachers' demo alone, which draws the teacher's
// pages there. Its layout sends them.
export const DEMO_ONLY = ['forTeachers', 'teacher', 'teacherBoard', 'teacherReport'] as const

function without(messages: object, groups: readonly string[]): Messages {
  return Object.fromEntries(Object.entries(messages).filter(([group]) => !groups.includes(group)))
}

export const clientMessages = (all: object): Messages => without(all, [...SERVER_ONLY, ...DEMO_ONLY])
export const demoMessages = (all: object): Messages => without(all, SERVER_ONLY)
