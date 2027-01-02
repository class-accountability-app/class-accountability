import { type NextRequest } from 'next/server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isUuid } from '@/lib/uuid'
import { chooseProject } from '../../switch-actions'

// A notification or a calendar entry about one project (0078). The board shows
// the project last chosen in this browser, which may be another one, so the
// link comes through here: this project becomes the chosen one, and the page
// opens on it. `?to=checkin` goes on to the check-in form.
//
// Only a project of the reader's own team is ever chosen (chooseProject). A
// finished one opens its summary; anything else just opens the board, which says
// by itself when the database doesn't answer.
export async function GET(request: NextRequest, { params }: { params: Promise<{ classId: string; projectId: string }> }) {
  const { classId, projectId } = await params
  if (!isUuid(classId)) redirect('/classes')
  const board = `/classes/${classId}/project`
  if (!isUuid(projectId)) redirect(board)

  const supabase = await createClient()
  const { data: project } = await supabase.from('projects').select('status').eq('id', projectId).maybeSingle<{ status: string }>()
  if (project?.status === 'done') redirect(`${board}/history/${projectId}`)
  if (project) await chooseProject(classId, projectId)
  redirect(project && request.nextUrl.searchParams.get('to') === 'checkin' ? `${board}/checkin` : board)
}
