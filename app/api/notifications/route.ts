import { getNotifications } from '../../../lib/api/business'
import { getCurrentUser } from '../../../lib/api/session'
import { can } from '../../../lib/permissions'

// The bell's notices as a plain GET, so loading them never re-renders the page (a server action did, and broke 404 pages)
export async function GET() {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) return Response.json([])
  try {
    return Response.json(await getNotifications())
  } catch {
    return Response.json([])
  }
}
