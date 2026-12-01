import { getSystemHealth } from '../../../../lib/api/health'
import { getCurrentUser } from '../../../../lib/api/session'
import { can } from '../../../../lib/permissions'

// The numbers behind System health, for its 5-second check. Read on this server, so the admin key stays here.
export async function GET() {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'system.health')) return new Response(null, { status: 403 })
  return Response.json(await getSystemHealth(), { headers: { 'Cache-Control': 'no-store' } })
}
