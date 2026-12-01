import 'server-only'
import { unstable_rethrow } from 'next/navigation'
import { getRecord } from './client'

export interface HealthSession {
  id: number
  username: string
  fullName: string
  roleName: string
  ip: string
  userAgent: string
  startedAt: string
  expiresAt: string
  newIp: boolean
  newDevice: boolean
  offHours: boolean
  current: boolean
}

export interface HealthLogin {
  id: number
  username: string
  fullName: string
  failedLogins: number
  lockedUntil: string
  locked: boolean
  lastLogin: string
}

export interface HealthPii {
  key: number
  username: string
  roleName: string
  opens: number
  records: number
  firstAt: string
  lastAt: string
}

// apiMs is timed here, from this server to the API and back. null = the API could not be reached.
export interface SystemHealth {
  apiMs: number | null
  dbOk: boolean
  dbMs: number | null
  auditOk: boolean
  auditMs: number | null
  uptimeSec: number | null
  serverTime: string
  sessions: HealthSession[]
  logins: HealthLogin[]
  pii: HealthPii[]
}

interface HealthRow {
  ServerTime: string
  ApiUptimeSec: number
  DbMs: number
  AuditDbOk: boolean
  AuditDbMs: number | null
  Sessions: Record<string, unknown>[]
  Logins: Record<string, unknown>[]
  Pii: Record<string, unknown>[]
}

const str = (value: unknown) => (value === null || value === undefined ? '' : String(value))

const EMPTY: Omit<SystemHealth, 'apiMs' | 'dbOk'> = {
  dbMs: null,
  auditOk: false,
  auditMs: null,
  uptimeSec: null,
  serverTime: '',
  sessions: [],
  logins: [],
  pii: [],
}

// Never throws for a down API or database: the page shows that as red instead of an error screen.
export async function getSystemHealth(): Promise<SystemHealth> {
  const start = Date.now()
  let row: HealthRow | null
  try {
    row = await getRecord<HealthRow>('/system-health')
  } catch (error) {
    unstable_rethrow(error) // a dead session still goes to the login page
    return { ...EMPTY, apiMs: null, dbOk: false }
  }
  const apiMs = Date.now() - start
  // The API answered, but its database query failed
  if (!row) return { ...EMPTY, apiMs, dbOk: false }

  return {
    apiMs,
    dbOk: true,
    dbMs: row.DbMs,
    auditOk: row.AuditDbOk,
    auditMs: row.AuditDbMs,
    uptimeSec: row.ApiUptimeSec,
    serverTime: row.ServerTime,
    sessions: row.Sessions.map(item => ({
      id: Number(item.AdminSessionID),
      username: str(item.Username),
      fullName: str(item.FullName),
      roleName: str(item.RoleName),
      ip: str(item.IPAddress),
      userAgent: str(item.UserAgent),
      startedAt: str(item.StartedAt),
      expiresAt: str(item.ExpiresAt),
      newIp: Boolean(item.NewIP),
      newDevice: Boolean(item.NewDevice),
      offHours: Boolean(item.OffHours),
      current: Boolean(item.IsCurrent),
    })),
    logins: row.Logins.map(item => ({
      id: Number(item.AdminUserID),
      username: str(item.Username),
      fullName: str(item.FullName),
      failedLogins: Number(item.FailedLogins) || 0,
      lockedUntil: str(item.LockedUntil),
      locked: Boolean(item.IsLocked),
      lastLogin: str(item.LastLoginDt),
    })),
    pii: row.Pii.map((item, index) => ({
      key: index,
      username: str(item.Username),
      roleName: str(item.RoleName),
      opens: Number(item.Opens) || 0,
      records: Number(item.Records) || 0,
      firstAt: str(item.FirstAt),
      lastAt: str(item.LastAt),
    })),
  }
}
