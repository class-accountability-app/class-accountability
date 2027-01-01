import { pickCurrentProject, sortProjects, type Sortable } from './current-project'

// Project first (2026-10-30, docs/plans/project-first-plan.md); since
// 2026-11-06 Home shows a summary of that project instead of redirecting. With
// projects in several classes it is the class whose project comes first
// (sortProjects), and every other class gets a link (2027-01-01), with the
// project its board opens: the one chosen there, else the first. Pure; Home
// reads the rows (RLS returns only my pods' projects).

export type HomeProjectRow = Sortable & { classId: string }

export function homeProjects<T extends HomeProjectRow>(
  projects: readonly T[],
  chosen: ReadonlyMap<string, string>, // class → project, from the cookie
  today: string
): { classId: string | null; others: T[] } {
  const sorted = sortProjects(projects, today)
  const classId = sorted[0]?.classId ?? null
  const otherClasses = new Set(sorted.map((p) => p.classId).filter((id) => id !== classId))
  const others = [...otherClasses].map((id) => pickCurrentProject(sorted.filter((p) => p.classId === id), chosen.get(id), today)!)
  return { classId, others: sortProjects(others, today) }
}
