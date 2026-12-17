'use client'

import { useEffect } from 'react'
import { celebrateTaskDone, readCelebrated, unseenFinishes, writeCelebrated, type DoneTask } from '@/lib/celebrate'

// 目標に届きました for tasks finished while the app was closed (0054 finishes a
// task in the database however its progress arrives: a Google sync, or an
// offline ＋記録 sent later). When the owner opens the board, this plays the
// celebration once for what this device hasn't celebrated yet: the newest
// task by name, the rest as 「ほか○件」. Renders nothing. `done` is my own
// tasks that reached their target recently, newest first (the board page).
export function BackgroundDoneCheck({ userId, done }: { userId: string; done: DoneTask[] }) {
  const key = done.map((t) => t.id).join(',')
  useEffect(() => {
    // A short wait: on a fresh load this effect runs before the layout's
    // DoneCelebration starts listening (effects run in tree order), and the
    // page gets a moment to settle before the card rises.
    const timer = setTimeout(() => {
      const { celebrate, remember } = unseenFinishes(readCelebrated(userId), done)
      writeCelebrated(userId, remember)
      if (celebrate.length > 0) celebrateTaskDone(celebrate[0].title, { more: celebrate.length - 1 })
    }, 600)
    return () => clearTimeout(timer)
    // `key` stands for `done`: rerun only when the set of tasks changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key])
  return null
}
