'use client'

import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { checkClassDetails } from '@/lib/class-details'
import { checkClassProject, type ClassProjectTaskRow } from '@/lib/class-project'
import * as rules from '@/lib/demo-class'
import type { DemoClass, DemoResult } from '@/lib/demo-class'
import type { ActionResult } from '@/lib/errors'
import { joinUrl } from '@/lib/join-link'
import { TeacherActionsContext, type TeacherActions } from '@/components/teacher/teacher-actions'

type Demo = {
  demo: DemoClass
  // The moment the server drew the page, so the browser draws the same words.
  now: Date
  origin: string
  qr: string
}
const DemoContext = createContext<Demo | null>(null)

export function useDemo(): Demo {
  const value = useContext(DemoContext)
  if (!value) throw new Error('useDemo needs a DemoProvider')
  return value
}

const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // generate_join_code() (0012)
const newCode = () => Array.from({ length: 8 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join('')

// Holds the public demo's class while the visitor looks around: it sits in
// the layout of /teachers/demo, so what they changed is still there on a
// team's board. The teacher's tools below it get these actions instead of the
// server's: nothing leaves the browser, and a reload starts over.
export function DemoProvider({ initial, now, origin, initialQr, children }: { initial: DemoClass; now: string; origin: string; initialQr: string; children: ReactNode }) {
  const [demo, setDemo] = useState(initial)
  const [qr, setQr] = useState(initialQr)
  // Two presses in a row must both count.
  const latest = useRef(initial)

  const actions = useMemo<TeacherActions>(() => {
    const change = async (by: (c: DemoClass) => DemoResult): Promise<ActionResult> => {
      const { next, error } = by(latest.current)
      latest.current = next
      setDemo(next)
      return { error }
    }
    // Never offered in the demo.
    const notHere = async (): Promise<ActionResult> => ({ error: 'notAllowed' })
    return {
      createTeam: (_, name, members) => change((c) => rules.createTeam(c, name, members)),
      moveStudent: (_, userId, to) => change((c) => rules.moveStudent(c, userId, to)),
      swapStudents: (_, a, b) => change((c) => rules.swapStudents(c, a, b)),
      autoSplit: (_, size) => change((c) => rules.autoSplit(c, size)),
      renameTeam: (_, teamId, name) => change((c) => rules.renameTeam(c, teamId, name)),
      setTeamSizeLimit: (_, limit) => change((c) => rules.setTeamSizeLimit(c, limit)),
      removeStudent: (_, userId) => change((c) => rules.removeStudent(c, userId)),
      postAnnouncement: (_, body) => change((c) => rules.postAnnouncement(c, body)),
      deleteAnnouncement: (_, id) => change((c) => rules.deleteAnnouncement(c, id)),
      addMilestone: (_, title, due, percent) => change((c) => rules.addMilestone(c, title, due, percent)),
      deleteMilestone: (_, id) => change((c) => rules.deleteMilestone(c, id)),
      setClassClosed: (_, closed) => change((c) => ({ next: { ...c, closed }, error: null })),
      updateClass: (_, formData) =>
        change((c) => {
          const { values, errors } = checkClassDetails(Object.fromEntries(formData))
          return Object.keys(errors).length > 0 ? { next: c, error: 'classFieldsRequired' } : { next: { ...c, details: values }, error: null }
        }),
      saveClassProject: async (_, projectId, formData) => {
        const checked = checkClassProject({
          title: String(formData.get('title') ?? ''),
          deadline: String(formData.get('deadline') ?? ''),
          every: String(formData.get('every') ?? ''),
          tasks: JSON.parse(String(formData.get('tasks') ?? '[]')) as ClassProjectTaskRow[],
        })
        if (!checked.ok) return { error: checked.problem, taskIndex: checked.taskIndex }
        return { ...(await change((c) => rules.saveClassProject(c, projectId, checked.value))), taskIndex: null }
      },
      deleteClassProject: (_, id) => change((c) => rules.deleteClassProject(c, id)),
      renewClassCode: async () => {
        const code = newCode()
        const { qrSvg } = await import('@/lib/qr')
        setQr(await qrSvg(joinUrl(origin, code)))
        return change((c) => ({ next: { ...c, code }, error: null }))
      },
      chooseFreeClass: notHere,
      startCardPayment: notHere,
      deleteClass: notHere,
      refresh: () => {},
    }
  }, [origin])

  const value = useMemo(() => ({ demo, now: new Date(now), origin, qr }), [demo, now, origin, qr])
  return (
    <DemoContext.Provider value={value}>
      <TeacherActionsContext.Provider value={actions}>{children}</TeacherActionsContext.Provider>
    </DemoContext.Provider>
  )
}
