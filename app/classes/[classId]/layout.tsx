import { ClassBar } from './class-bar'

// Every page of a class gets the class bar (back to the list, switch class).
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
