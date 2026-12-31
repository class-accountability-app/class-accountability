import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { DemoClassScreen } from '@/components/teacher/demo/demo-screens'
import { TEACHER_DEMO_PATH } from '@/lib/contact'

// The class page of the demo (see layout.tsx).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: { absolute: t('teacherDemoTitle') },
    robots: { index: true, follow: true },
    alternates: { canonical: TEACHER_DEMO_PATH },
  }
}

export default function TeacherDemoPage() {
  return <DemoClassScreen />
}
