import type { Metadata } from 'next'
import { DemoBoardScreen } from '@/components/teacher/demo/demo-screens'
import { TEACHER_DEMO_BOARD_PATH } from '@/lib/contact'
import { pageTitle } from '@/lib/page-title'

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await pageTitle('demoBoard')),
    robots: { index: true, follow: true },
    alternates: { canonical: TEACHER_DEMO_BOARD_PATH },
  }
}

// ?project= says which one; without it, the first team's (see ../layout.tsx).
export default async function TeacherDemoBoardPage({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const { project } = await searchParams
  return <DemoBoardScreen projectId={typeof project === 'string' ? project : undefined} />
}
