import { isSessionAlive } from '../../../lib/api/session'

// Is this tab's session still valid? A plain GET, so the check never re-renders the page (a server action did, and broke 404 pages)
export async function GET() {
  return Response.json({ alive: await isSessionAlive() })
}
