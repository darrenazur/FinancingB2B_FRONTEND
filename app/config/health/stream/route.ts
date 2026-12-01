import { streamResponse } from '../../../../lib/api/client'
import { getCurrentUser } from '../../../../lib/api/session'
import { can } from '../../../../lib/permissions'

// The API's "something changed" signals for System health, passed through this server so the admin key stays here.
// request.signal closes the API's stream when the page closes.
export async function GET(request: Request) {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'system.health')) return new Response(null, { status: 403 })
  return streamResponse('/system-health-stream', request.signal)
}
