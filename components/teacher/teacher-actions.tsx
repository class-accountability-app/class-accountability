'use client'

import { createContext, useContext } from 'react'
import { useRouter } from 'next/navigation'
import { deleteClassProject, saveClassProject } from '@/app/classes/[classId]/class-project-actions'
import { deleteClass, removeStudent, renewClassCode, setClassClosed, updateClass } from '@/app/classes/[classId]/class-settings-actions'
import {
  addMilestone,
  autoSplit,
  chooseFreeClass,
  createTeam,
  deleteAnnouncement,
  deleteMilestone,
  moveStudent,
  postAnnouncement,
  renameTeam,
  setTeamSizeLimit,
  startCardPayment,
  swapStudents,
} from '@/app/classes/[classId]/organizer-actions'

// What the teacher's tools do when a button is pressed. In the app these are
// the server actions, and `refresh` reads the page again. The public demo
// (components/teacher/demo/) puts its own in this context, which only change
// what is on the screen, so it can use the very same tools.
const SERVER_ACTIONS = {
  addMilestone,
  autoSplit,
  chooseFreeClass,
  createTeam,
  deleteAnnouncement,
  deleteClass,
  deleteClassProject,
  deleteMilestone,
  moveStudent,
  postAnnouncement,
  removeStudent,
  renameTeam,
  renewClassCode,
  saveClassProject,
  setClassClosed,
  setTeamSizeLimit,
  startCardPayment,
  swapStudents,
  updateClass,
}

export type TeacherActions = typeof SERVER_ACTIONS & { refresh: () => void }

export const TeacherActionsContext = createContext<TeacherActions | null>(null)

export function useTeacherActions(): TeacherActions {
  const router = useRouter()
  return useContext(TeacherActionsContext) ?? { ...SERVER_ACTIONS, refresh: () => router.refresh() }
}
