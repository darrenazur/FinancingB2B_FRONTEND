'use client'

import { type ReactNode, useEffect, useState } from 'react'
import { revokeSession } from '../../app/config/security/actions'
import type { HealthLogin, HealthPii, HealthSession, SystemHealth } from '../../lib/api/health'
import { SaveState } from '../../lib/config/resources'
import { formatDateTime } from '../../lib/format'
import { t } from '../../lib/captions/t'
import ConfirmAction from '../actions/ConfirmAction'
import StatusBadge from '../StatusBadge'
import DataTable, { Column } from '../table/DataTable'
import { useLiveHealth } from './useLiveHealth'

// The rules behind each colour. Each card shows its rule, so a colour is never a mystery.
const SPEED_GOOD_MS = 300
const SPEED_SLOW_MS = 1000
const FAILED_WATCH = 3
const PII_WATCH = 50
const PII_ACT = 150

type Tone = 'good' | 'warn' | 'bad'
const RANK: Record<Tone, number> = { good: 0, warn: 1, bad: 2 }
const worst = (tones: Tone[]) => tones.reduce<Tone>((a, b) => (RANK[b] > RANK[a] ? b : a), 'good')
const toneLabel = (tone: Tone) => t(tone === 'good' ? 'UI_HEALTH_ALL_GOOD' : tone === 'warn' ? 'UI_HEALTH_WATCH' : 'UI_HEALTH_ACT')
const speedTone = (ms: number | null): Tone => (ms === null ? 'bad' : ms < SPEED_GOOD_MS ? 'good' : ms < SPEED_SLOW_MS ? 'warn' : 'bad')

// Product names, never translated. Order matters: Edge and Opera also say Chrome, and Chrome also says Safari.
const BROWSERS: [RegExp, string][] = [[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/Chrome\//, 'Chrome'], [/Firefox\//, 'Firefox'], [/Safari\//, 'Safari']]
const SYSTEMS: [RegExp, string][] = [[/iPhone|iPad/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac']]
const firstMatch = (list: [RegExp, string][], agent: string) => list.find(([pattern]) => pattern.test(agent))?.[1] ?? ''

// A short name for the browser and system, from the user agent the browser sent at sign-in
function deviceLabel(agent: string) {
  return [firstMatch(BROWSERS, agent), firstMatch(SYSTEMS, agent)].filter(Boolean).join(' on ') || agent.slice(0, 40)
}

// The server time is a true UTC moment, unlike the database's Manila times that formatDateTime shows as stored
const manilaTime = (iso: string) => new Date(iso).toLocaleString('en-PH', {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
})

function uptime(seconds: number | null) {
  if (seconds === null) return t('UI_HEALTH_DOWN')
  return t('UI_HEALTH_UPTIME_VALUE', { hours: Math.floor(seconds / 3600), minutes: Math.floor((seconds % 3600) / 60) })
}

function Card({ label, value, tone, rule }: { label: string; value: string; tone: Tone; rule: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-medium text-body">{label}</p>
        <StatusBadge label={toneLabel(tone)} tone={tone} />
      </div>
      <p className="mt-3 text-2xl font-semibold text-ink">{value}</p>
      <p className="mt-2 text-sm text-muted">{rule}</p>
    </div>
  )
}

const end = (session: HealthSession) => (): Promise<SaveState> => revokeSession(session.id)

const SESSION_COLUMNS: Column<HealthSession>[] = [
  {
    key: 'user',
    label: 'UI_HEALTH_USER',
    text: s => `${s.fullName} ${s.username} ${s.roleName}`,
    render: s => (
      <>
        <p className="whitespace-nowrap">{s.fullName}</p>
        <p className="text-sm font-normal text-muted">{s.username} · {s.roleName}</p>
      </>
    ),
  },
  {
    key: 'device',
    label: 'UI_HEALTH_DEVICE',
    text: s => `${s.ip} ${deviceLabel(s.userAgent)}`,
    render: s => (
      <>
        <p className="whitespace-nowrap">{s.ip || '-'}</p>
        <p className="text-sm font-normal text-muted">{deviceLabel(s.userAgent)}</p>
      </>
    ),
  },
  { key: 'started', label: 'UI_HEALTH_STARTED', text: s => formatDateTime(s.startedAt), compare: (a, b) => a.startedAt.localeCompare(b.startedAt) },
  { key: 'ends', label: 'UI_HEALTH_ENDS', text: s => formatDateTime(s.expiresAt), compare: (a, b) => a.expiresAt.localeCompare(b.expiresAt) },
  {
    key: 'flags',
    label: 'UI_HEALTH_FLAGS',
    text: s => [s.current && t('UI_HEALTH_YOU'), s.newIp && t('UI_HEALTH_NEW_IP'), s.newDevice && t('UI_HEALTH_NEW_DEVICE'), s.offHours && t('UI_HEALTH_NIGHT')].filter(Boolean).join(', '),
    render: s => (
      <div className="flex flex-wrap gap-1.5">
        {s.current && <StatusBadge label={t('UI_HEALTH_YOU')} tone="neutral" />}
        {s.newIp && <StatusBadge label={t('UI_HEALTH_NEW_IP')} tone="warn" />}
        {s.newDevice && <StatusBadge label={t('UI_HEALTH_NEW_DEVICE')} tone="warn" />}
        {s.offHours && <StatusBadge label={t('UI_HEALTH_NIGHT')} tone="warn" />}
      </div>
    ),
  },
]

const piiTone = (opens: number): Tone => (opens >= PII_ACT ? 'bad' : opens >= PII_WATCH ? 'warn' : 'good')

// Small lists, so plain tables: one DataTable per page keeps its search and sort for that page
const TABLE_HEAD = 'sticky top-0 z-10 bg-surface shadow-[0_1px_0_var(--border)]'
const HEADER_CELL = 'px-5 py-4 font-medium'
const CELL = 'px-5 py-5'

function Section({ title, empty, isEmpty, children }: { title: string; empty: string; isEmpty: boolean; children: ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">{title}</h2>
      <div className="max-h-96 overflow-auto rounded-2xl border border-line bg-surface">
        {isEmpty ? <p className="px-5 py-8 text-center text-muted">{empty}</p> : children}
      </div>
    </section>
  )
}

function LoginsTable({ logins }: { logins: HealthLogin[] }) {
  return (
    <table className="w-full min-w-[800px] text-left">
      <thead className={TABLE_HEAD}>
        <tr className="text-sm text-muted">
          <th className={HEADER_CELL}>{t('UI_HEALTH_USER')}</th>
          <th className={`${HEADER_CELL} text-right`}>{t('UI_HEALTH_IN_A_ROW')}</th>
          <th className={HEADER_CELL}>{t('UI_HEALTH_LOCKED_UNTIL')}</th>
          <th className={HEADER_CELL}>{t('UI_HEALTH_LAST_SIGN_IN')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line text-base text-body">
        {[...logins].sort((a, b) => b.failedLogins - a.failedLogins).map(l => (
          <tr key={l.id}>
            <td className={CELL}>
              <p className="whitespace-nowrap font-medium text-ink">{l.fullName}</p>
              <p className="text-sm text-muted">{l.username}</p>
            </td>
            <td className={`${CELL} text-right tabular-nums`}>{l.failedLogins}</td>
            <td className={CELL}>
              <StatusBadge
                label={l.locked ? formatDateTime(l.lockedUntil) : t('UI_HEALTH_NOT_LOCKED')}
                tone={l.locked ? 'bad' : l.failedLogins >= FAILED_WATCH ? 'warn' : 'neutral'}
              />
            </td>
            <td className={`${CELL} whitespace-nowrap`}>{l.lastLogin ? formatDateTime(l.lastLogin) : '-'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PiiTable({ pii }: { pii: HealthPii[] }) {
  return (
    <table className="w-full min-w-[800px] text-left">
      <thead className={TABLE_HEAD}>
        <tr className="text-sm text-muted">
          <th className={HEADER_CELL}>{t('UI_HEALTH_USER')}</th>
          <th className={`${HEADER_CELL} text-right`}>{t('UI_HEALTH_OPENS')}</th>
          <th className={`${HEADER_CELL} text-right`}>{t('UI_HEALTH_RECORDS')}</th>
          <th className={HEADER_CELL}>{t('UI_HEALTH_FIRST')}</th>
          <th className={HEADER_CELL}>{t('UI_HEALTH_LAST')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line text-base text-body">
        {[...pii].sort((a, b) => b.opens - a.opens).map(p => (
          <tr key={p.key}>
            <td className={CELL}>
              <p className="whitespace-nowrap font-medium text-ink">{p.username}</p>
              <p className="text-sm text-muted">{p.roleName}</p>
            </td>
            <td className={`${CELL} text-right`}>
              <StatusBadge label={String(p.opens)} tone={piiTone(p.opens) === 'good' ? 'neutral' : piiTone(p.opens)} />
            </td>
            <td className={`${CELL} text-right tabular-nums`}>{p.records}</td>
            <td className={`${CELL} whitespace-nowrap`}>{formatDateTime(p.firstAt)}</td>
            <td className={`${CELL} whitespace-nowrap`}>{formatDateTime(p.lastAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// Its own one-second tick, so the page around it doesn't redraw every second
function UpdatedAgo({ at }: { at: number }) {
  const [now, setNow] = useState(at)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000)
    return () => clearInterval(timer)
  }, [])
  return <p className="text-sm text-muted">{t('UI_HEALTH_UPDATED', { seconds: Math.max(0, Math.round((now - at) / 1000)) })}</p>
}

export default function HealthView({ health: initial }: { health: SystemHealth }) {
  const { health, live, updatedAt } = useLiveHealth(initial)

  const lockedCount = health.logins.filter(l => l.locked).length
  const failedCount = health.logins.filter(l => !l.locked && l.failedLogins >= FAILED_WATCH).length
  const newPlaceCount = health.sessions.filter(s => s.newIp || s.newDevice).length
  const nightCount = health.sessions.filter(s => s.offHours).length
  const piiTop = health.pii.reduce((max, p) => Math.max(max, p.opens), 0)

  const tones = {
    api: speedTone(health.apiMs),
    db: health.dbOk ? speedTone(health.dbMs) : 'bad' as Tone,
    audit: health.auditOk ? speedTone(health.auditMs) : 'bad' as Tone,
    locked: (lockedCount > 0 ? 'bad' : 'good') as Tone,
    failed: (failedCount > 0 ? 'warn' : 'good') as Tone,
    newPlace: (newPlaceCount > 0 ? 'warn' : 'good') as Tone,
    night: (nightCount > 0 ? 'warn' : 'good') as Tone,
    pii: piiTone(piiTop),
  }
  const overall = worst(Object.values(tones))
  const ms = (value: number | null, ok = true) => (ok && value !== null ? t('UI_HEALTH_MS', { ms: value }) : t('UI_HEALTH_DOWN'))
  const speedRule = t('UI_HEALTH_SPEED_RULE', { good: SPEED_GOOD_MS, slow: SPEED_SLOW_MS })

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <StatusBadge label={toneLabel(overall)} tone={overall} />
          <p className="text-sm text-muted">{t('UI_HEALTH_UPTIME_RULE', { time: health.serverTime ? manilaTime(health.serverTime) : '-' })}</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge label={t(live ? 'UI_HEALTH_LIVE' : 'UI_HEALTH_POLLING')} tone={live ? 'good' : 'neutral'} />
          <UpdatedAgo key={updatedAt} at={updatedAt} />
        </div>
      </div>

      <section className="mb-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Card label={t('UI_HEALTH_API')} value={ms(health.apiMs)} tone={tones.api} rule={speedRule} />
        <Card label={t('UI_HEALTH_DATABASE')} value={ms(health.dbMs, health.dbOk)} tone={tones.db} rule={speedRule} />
        <Card label={t('UI_HEALTH_AUDIT_DATABASE')} value={ms(health.auditMs, health.auditOk)} tone={tones.audit} rule={speedRule} />
        <Card label={t('UI_HEALTH_UPTIME')} value={uptime(health.uptimeSec)} tone={health.uptimeSec === null ? 'bad' : 'good'} rule={t('UI_HEALTH_UPTIME_HINT')} />
      </section>

      <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">{t('UI_HEALTH_SIGNALS')}</h2>
      <section className="mb-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-5">
        <Card label={t('UI_HEALTH_LOCKED')} value={String(lockedCount)} tone={tones.locked} rule={t('UI_HEALTH_LOCKED_RULE')} />
        <Card label={t('UI_HEALTH_FAILED')} value={String(failedCount)} tone={tones.failed} rule={t('UI_HEALTH_FAILED_RULE', { count: FAILED_WATCH })} />
        <Card label={t('UI_HEALTH_NEW_PLACE')} value={String(newPlaceCount)} tone={tones.newPlace} rule={t('UI_HEALTH_NEW_PLACE_RULE')} />
        <Card label={t('UI_HEALTH_OFF_HOURS')} value={String(nightCount)} tone={tones.night} rule={t('UI_HEALTH_OFF_HOURS_RULE')} />
        <Card label={t('UI_HEALTH_PII_HEAVY')} value={String(piiTop)} tone={tones.pii} rule={t('UI_HEALTH_PII_RULE', { watch: PII_WATCH, act: PII_ACT })} />
      </section>

      <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">{t('UI_HEALTH_SESSIONS')}</h2>
      <div className="mb-10">
        <DataTable
          rows={health.sessions}
          columns={SESSION_COLUMNS}
          rowKey={s => s.id}
          defaultSort={{ key: 'started', direction: 'desc' }}
          searchLabel={t('UI_HEALTH_SEARCH_SESSIONS')}
          emptyText={t('UI_HEALTH_SESSIONS_EMPTY')}
          minWidth="1000px"
          toolbar={null}
          rowActions={s => (s.current ? null : (
            <div className="flex justify-end">
              <ConfirmAction
                label={t('UI_HEALTH_END_SESSION')}
                title={t('UI_HEALTH_END_SESSION_TITLE', { user: s.username })}
                message={t('UI_HEALTH_END_SESSION_MESSAGE')}
                action={end(s)}
              />
            </div>
          ))}
        />
      </div>

      <Section title={t('UI_HEALTH_LOGINS')} empty={t('UI_HEALTH_LOGINS_EMPTY')} isEmpty={health.logins.length === 0}>
        <LoginsTable logins={health.logins} />
      </Section>

      <Section title={t('UI_HEALTH_PII')} empty={t('UI_HEALTH_PII_EMPTY')} isEmpty={health.pii.length === 0}>
        <PiiTable pii={health.pii} />
      </Section>
    </>
  )
}
