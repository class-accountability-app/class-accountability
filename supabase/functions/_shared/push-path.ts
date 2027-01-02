// Where tapping a push takes the student. The payload may carry a path, but
// only one of these app pages: the service worker (public/sw.js) accepts a
// path only if it matches PUSH_PATH (a class page for the organizer, 0038; the
// project board; a meeting page; Home, for news of several classes, 0077) and opens 声かけ (/nudges) otherwise, so a
// push can never send anyone off the app or to an unexpected page.
// push-path.test.ts checks that sw.js uses this exact pattern.

export const PUSH_PATH =
  /^\/(classes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/project(\/meetings\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)?)?$/

export function projectPath(classId: string): string {
  return `/classes/${classId}/project`
}

export function meetingPath(classId: string, pollId: string): string {
  return `/classes/${classId}/project/meetings/${pollId}`
}

// The project all the news is about, or undefined when it is about several. It
// goes beside the path (0078): a team can have several projects, and the board
// shows the one last chosen in that browser. The service worker makes
// /project/open/<id> of the two; one from before this only uses the path.
export function oneProject(projectIds: string[]): string | undefined {
  return new Set(projectIds).size === 1 ? projectIds[0] : undefined
}

// The organizer's class page (0038: the team-inactive alert).
export function classPath(classId: string): string {
  return `/classes/${classId}`
}

// The board when all the news is of one class, Home when it is of several.
export function boardsPath(classIds: string[]): string {
  return new Set(classIds).size === 1 ? projectPath(classIds[0]) : '/'
}
