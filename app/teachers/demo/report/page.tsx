import type { Metadata } from 'next'
import { DemoReportScreen } from '@/components/teacher/demo/demo-screens'
import { TEACHER_DEMO_REPORT_PATH } from '@/lib/contact'
import { pageTitle } from '@/lib/page-title'

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await pageTitle('demoReport')),
    robots: { index: true, follow: true },
    alternates: { canonical: TEACHER_DEMO_REPORT_PATH },
  }
}

// ?project= says which one; without it, the first team's (see ../layout.tsx).
export default async function TeacherDemoReportPage({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const { project } = await searchParams
  return <DemoReportScreen projectId={typeof project === 'string' ? project : undefined} />
}
