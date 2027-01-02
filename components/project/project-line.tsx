import { getTranslations } from 'next-intl/server'

// Which project a page is about, in a team that has several going on
// (2027-01-02: the check-in didn't say). With one there is nothing to tell
// apart, so nothing shows.
export async function ProjectLine({ projects, project }: { projects: readonly { id: string }[]; project: { title: string } }) {
  if (projects.length < 2) return null
  const t = await getTranslations('project')
  return (
    <p className="text-sm leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{t('ofProject', { title: project.title })}</p>
  )
}
