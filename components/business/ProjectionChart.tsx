'use client'

import { useState, type ReactNode } from 'react'
import { formatMoney } from '../../lib/format'
import { t } from '../../lib/captions/t'
import { formatMonth } from './display'

// Line charts of month-end figures, one per scenario, sharing one scale and one set of toggles.
// Colour = the figure (series 3 capital, series 1 portfolio, series 2 debt); solid = actual months, dashed = projected months,
// joined at the last actual month. SVG, so it prints; each point has a native tooltip, and the tables carry the numbers.
export interface ChartPoint { month: string; value: number }
export interface ChartLine { actual: ChartPoint[]; projected: ChartPoint[] }
export interface ChartData {
  title: string
  capital: ChartLine
  portfolio: ChartLine
  debt: ChartLine
  facts: [string, string][]
  // Shown under the chart (a note, the plan's difference)
  after?: ReactNode
}
type Key = 'capital' | 'portfolio' | 'debt'

const SERIES: { key: Key; label: string; color: string }[] = [
  { key: 'capital', label: 'UI_SHR_SERIES_CAPITAL', color: 'var(--series-3)' },
  { key: 'portfolio', label: 'UI_SHR_SERIES_PORTFOLIO', color: 'var(--series-1)' },
  { key: 'debt', label: 'UI_SHR_SERIES_DEBT', color: 'var(--series-2)' },
]
const W = 800
const H = 230
const PAD = { left: 64, right: 96, top: 16, bottom: 30 }
const TICKS = 4
const plotW = W - PAD.left - PAD.right
const plotH = H - PAD.top - PAD.bottom

// ₱300k, ₱1.2M: axis and end labels; the tooltips show full pesos
function compact(value: number) {
  const abs = Math.abs(value)
  const trim = (v: number) => String(Math.round(v * 10) / 10)
  if (abs >= 1_000_000) return `₱${trim(value / 1_000_000)}M`
  if (abs >= 1_000) return `₱${trim(value / 1_000)}k`
  return `₱${Math.round(value)}`
}

// A round top for the axis: 1, 2 or 5 × a power of ten per step
function niceMax(value: number) {
  if (value <= 0) return 1
  const raw = value / TICKS
  const power = 10 ** Math.floor(Math.log10(raw))
  return ([1, 2, 5, 10].map(m => m * power).find(s => s >= raw) ?? raw) * TICKS
}

function Swatch({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width="22" height="8" aria-hidden="true">
      <line x1="1" y1="4" x2="21" y2="4" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray={dashed ? '5 4' : undefined} />
    </svg>
  )
}

function Chart({ data, shown, yMax }: { data: ChartData; shown: Key[]; yMax: number }) {
  // The months on the x axis: the portfolio line's (both lines cover the same months)
  const months = [...data.portfolio.actual, ...data.portfolio.projected].map(p => p.month)
  const actualCount = data.portfolio.actual.length
  const x = (i: number) => PAD.left + (months.length > 1 ? (i * plotW) / (months.length - 1) : plotW / 2)
  const y = (value: number) => PAD.top + plotH - (Math.max(0, value) / yMax) * plotH
  const path = (points: { i: number; value: number }[]) => points.map(p => `${x(p.i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const showMonth = (i: number) => i === 0 || i === months.length - 1 || months[i].endsWith('-01') || (months.length <= 8 && i % 2 === 0)

  // Each shown line's points, its last actual point and its end point
  const drawn = SERIES.filter(s => shown.includes(s.key)).map(s => {
    const line = data[s.key]
    const actual = line.actual.map((p, i) => ({ i, value: p.value }))
    // The projected part starts at the last actual point so the two read as one line
    const join = actual.length > 0 ? [actual[actual.length - 1]] : []
    const projected = [...join, ...line.projected.map((p, k) => ({ i: actualCount + k, value: p.value }))]
    return { ...s, line, actual, projected, last: actual[actual.length - 1], end: projected.length > 1 ? projected[projected.length - 1] : undefined }
  })
  // Labels that would sit on each other: beside the last actual dot (to its left) and beside the end dot (to its right),
  // labels closer than GAP are pushed apart, top to bottom, so each stays readable
  const GAP = 15
  const spread = (labels: { key: Key; y: number }[]) => {
    const sorted = [...labels].sort((a, b) => a.y - b.y)
    for (let k = 1; k < sorted.length; k++) {
      if (sorted[k].y - sorted[k - 1].y < GAP) {
        const middle = (sorted[k].y + sorted[k - 1].y) / 2
        sorted[k - 1].y = middle - GAP / 2
        sorted[k].y = middle + GAP / 2
      }
    }
    // A third label can now crowd the one above it: walk down once more so every gap is at least GAP
    for (let k = 1; k < sorted.length; k++) sorted[k].y = Math.max(sorted[k].y, sorted[k - 1].y + GAP)
    return new Map(sorted.map(l => [l.key, l.y]))
  }
  const lastLabelY = spread(drawn.filter(d => d.last).map(d => ({ key: d.key, y: y(d.last!.value) + 4 })))
  const endLabelY = spread(drawn.filter(d => d.end).map(d => ({ key: d.key, y: y(d.end!.value) + 4 })))

  return (
    <figure className="print:break-inside-avoid">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <span className="text-base font-semibold text-ink">{data.title}</span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-body">
          {SERIES.filter(s => shown.includes(s.key)).map(s => (
            <span key={s.key} className="flex items-center gap-1.5"><Swatch color={s.color} />{t(s.label)}</span>
          ))}
          <span className="flex items-center gap-1.5"><Swatch color="var(--text-muted)" />{t('UI_SHR_LEGEND_ACTUAL')}</span>
          <span className="flex items-center gap-1.5"><Swatch color="var(--text-muted)" dashed />{t('UI_SHR_LEGEND_PROJECTED')}</span>
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
        aria-label={`${data.title}. ${SERIES.filter(s => shown.includes(s.key)).map(s => t(s.label)).join(', ')}`}>
        {Array.from({ length: TICKS + 1 }, (_, k) => {
          const value = (yMax / TICKS) * k
          return (
            <g key={k}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(value)} y2={y(value)} stroke="var(--border-subtle)" strokeWidth="1" />
              <text x={PAD.left - 8} y={y(value) + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)">{compact(value)}</text>
            </g>
          )
        })}
        {months.map((month, i) => showMonth(i) && (
          <text key={month} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--text-muted)">{formatMonth(`${month}-01`)}</text>
        ))}
        {drawn.map(s => {
          const { line, actual, projected, last, end } = s
          return (
            <g key={s.key}>
              {actual.length > 1 && <polyline points={path(actual)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
              {projected.length > 1 && (
                <polyline points={path(projected)} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray="6 5" strokeLinejoin="round" strokeLinecap="round" />
              )}
              {last && (
                <g>
                  <circle cx={x(last.i)} cy={y(last.value)} r="4.5" fill={s.color} stroke="var(--bg-surface)" strokeWidth="2" />
                  <text x={x(last.i) - 10} y={lastLabelY.get(s.key)} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--text-primary)">{compact(last.value)}</text>
                </g>
              )}
              {end && (
                <g>
                  <circle cx={x(end.i)} cy={y(end.value)} r="4.5" fill={s.color} stroke="var(--bg-surface)" strokeWidth="2" />
                  <text x={x(end.i) + 10} y={endLabelY.get(s.key)} fontSize="12" fontWeight="600" fill="var(--text-primary)">{compact(end.value)}</text>
                </g>
              )}
              {/* Hover: a wide invisible target per month, with the figure, the month and the full amount */}
              {[...line.actual, ...line.projected].map((p, i) => (
                <circle key={`hit-${p.month}`} cx={x(i)} cy={y(p.value)} r="12" fill="transparent">
                  <title>{`${t(s.label)}, ${formatMonth(`${p.month}-01`)}: ${formatMoney(p.value.toFixed(2))}${i >= actualCount ? ` (${t('UI_SHR_LEGEND_PROJECTED')})` : ''}`}</title>
                </circle>
              ))}
            </g>
          )
        })}
      </svg>
      <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-3">
        {data.facts.map(([name, value]) => (
          <div key={name}>
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {data.after}
    </figure>
  )
}

// The charts, one under the other, with one row of toggles for all of them (screen only; print follows what is ticked)
export default function ProjectionCharts({ charts }: { charts: ChartData[] }) {
  const [shown, setShown] = useState<Key[]>(['capital', 'portfolio', 'debt'])
  const toggle = (key: Key) => setShown(list => list.includes(key) ? list.filter(k => k !== key) : [...list, key])
  // One scale for every chart, from the lines that are shown
  const values = charts.flatMap(c => shown.flatMap(key => [...c[key].actual, ...c[key].projected].map(p => p.value)))
  const yMax = niceMax(Math.max(0, ...values) * 1.05)

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-body print:hidden">
        <span className="font-medium text-ink">{t('UI_SHR_SHOW')}</span>
        {SERIES.map(s => (
          <label key={s.key} className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={shown.includes(s.key)} onChange={() => toggle(s.key)} className="h-4 w-4 accent-[var(--blue-primary)]" />
            <Swatch color={s.color} />
            {t(s.label)}
          </label>
        ))}
      </div>
      <div className="space-y-8 print:space-y-4">
        {charts.map(chart => <Chart key={chart.title} data={chart} shown={shown} yMax={yMax} />)}
      </div>
    </div>
  )
}
