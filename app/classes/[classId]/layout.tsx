import { ClassBar } from './class-bar'

// The class bar: back to the list, switch class, and on every page the note
// that a class is closed.
// template.tsx below fades the pages in (components/page-transition.tsx).
export default async function ClassLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ classId: string }>
}) {
  const { classId } = await params
  return (
    <>
      <ClassBar classId={classId} />
      {children}
    </>
  )
}
