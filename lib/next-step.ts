// 次にやること (Prompt 11b, project first since 2026-10-30): the one most
// useful thing a student can do next, on Home (across their classes) and on a
// class page (that class only). Plain data in, plain data out: the card picks
// the words and the button.
//
// In order, the first that applies:
//   no class as a student    → join; create a class, for a teacher who has none
//                              yet (0059); for an organizer, share the link of a
//                              class without teams, else see the teams' progress
//   invited to a team        → see the invitation
//   a team without a project → start the project
//   no team                  → start or join a team
//   alone in a team          → invite classmates (the TEAM code and QR, on the
//                              board and the class page; never the class link)
//   otherwise                → open the project

// Where the class page shows a teacher the teams' progress.
export const TEAM_PROGRESS_ID = 'team-progress'

export type NextStepClass = {
  id: string
  name: string
  organizer: boolean
  // My active team here and how many are in it, or null for no team.
  podSize: number | null
  // A pending invitation to a team in this class, addressed to me.
  invited: boolean
  // A class I run already has a team (organizers only).
  hasTeams?: boolean
  // My team's project here.
  project: 'none' | 'started'
}

export type NextStep =
  | { kind: 'join' }
  | { kind: 'createClass' }
  | { kind: 'share'; classId: string; className: string }
  | { kind: 'teams'; classId: string; className: string }
  | { kind: 'invitation'; classId: string; className: string }
  | { kind: 'startProject'; classId: string; className: string }
  | { kind: 'pod'; classId: string; className: string }
  | { kind: 'invite'; classId: string; className: string }
  | { kind: 'openProject'; classId: string; className: string }

export function nextStep({
  classes,
  canCreate = false,
}: {
  // In the order the student joined them.
  classes: NextStepClass[]
  // The account may create classes (profiles.can_create_classes).
  canCreate?: boolean
}): NextStep {
  const studying = classes.filter((c) => !c.organizer)
  if (studying.length === 0) {
    const toFill = classes.find((c) => c.organizer && !c.hasTeams)
    if (toFill) return { kind: 'share', classId: toFill.id, className: toFill.name }
    // Several classes under way: the newest one.
    const underWay = classes.findLast((c) => c.organizer)
    if (underWay) return { kind: 'teams', classId: underWay.id, className: underWay.name }
    return { kind: canCreate ? 'createClass' : 'join' }
  }
  const step = (kind: Exclude<NextStep['kind'], 'join' | 'createClass'>, c: NextStepClass) =>
    ({ kind, classId: c.id, className: c.name }) as NextStep

  const invited = studying.find((c) => c.podSize === null && c.invited)
  if (invited) return step('invitation', invited)

  const toStart = studying.find((c) => c.podSize !== null && c.project === 'none')
  if (toStart) return step('startProject', toStart)

  const teamless = studying.find((c) => c.podSize === null)
  if (teamless) return step('pod', teamless)

  const alone = studying.find((c) => c.podSize === 1)
  if (alone) return step('invite', alone)

  return step('openProject', studying.find((c) => c.project === 'started') ?? studying[0])
}
