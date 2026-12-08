import type { ScoreRow } from '../../lib/api/financing'
import { bandLabel, num, toScale } from '../../lib/credit/score'
import { t } from '../../lib/captions/t'

// Semicircle from SCORE_SCALE_MIN (left) to SCORE_SCALE_MAX (right), one band per grade from the grade settings,
// a marker at the partner's credit score, the number and its band in the middle. Red to gray to green:
// E and D are the red side, C the neutral middle, B and A the green side; each band also carries its grade letter.
const CX = 160
const CY = 150
const R = 120
const STROKE = 26
const GAP_DEG = 1 // surface gap between bands

const BANDS: { grade: string; color: string; opacity: number }[] = [
  { grade: 'E', color: 'var(--red)', opacity: 1 },
  { grade: 'D', color: 'var(--red)', opacity: 0.5 },
  { grade: 'C', color: 'var(--border)', opacity: 1 },
  { grade: 'B', color: 'var(--green)', opacity: 0.55 },
  { grade: 'A', color: 'var(--green)', opacity: 1 },
]

// Score -> angle: 180 degrees at the minimum (left), 0 at the maximum (right)
function point(angleDeg: number, radius: number) {
  const a = (angleDeg * Math.PI) / 180
  return { x: CX + radius * Math.cos(a), y: CY - radius * Math.sin(a) }
}

function arc(fromDeg: number, toDeg: number) {
  const start = point(fromDeg, R)
  const end = point(toDeg, R)
  return `M ${start.x} ${start.y} A ${R} ${R} 0 0 1 ${end.x} ${end.y}`
}

export default function ScoreGauge({ score }: { score: ScoreRow }) {
  const min = num(score.ScaleMin)
  const max = num(score.ScaleMax)
  const span = max - min || 1
  const angle = (value: number) => 180 - (Math.min(max, Math.max(min, value)) - min) / span * 180
  const isNew = String(score.Grade) === 'NEW'

  // Band edges on the 300-1000 scale, from the grade cutoffs (0-100 settings)
  const cuts = [min, ...[score.GradeD, score.GradeC, score.GradeB, score.GradeA].map(cut => num(toScale(score, cut))), max]
  const value = num(score.CreditScore)
  const marker = point(angle(value), R)

  return (
    <figure className="flex flex-col items-center">
      <svg viewBox="0 0 320 180" className="w-full max-w-sm" role="img"
        aria-label={isNew ? t('UI_BAND_NEW') : t('UI_SCORE_GAUGE_LABEL', { score: String(value), band: bandLabel(String(score.Grade)), min: String(min), max: String(max) })}>
        {BANDS.map((band, i) => {
          const from = angle(cuts[i]) - (i === 0 ? 0 : GAP_DEG / 2)
          const to = angle(cuts[i + 1]) + (i === BANDS.length - 1 ? 0 : GAP_DEG / 2)
          const mid = point((angle(cuts[i]) + angle(cuts[i + 1])) / 2, R)
          return (
            <g key={band.grade}>
              <path d={arc(from, to)} fill="none" stroke={band.color} strokeOpacity={band.opacity} strokeWidth={STROKE} />
              <text x={mid.x} y={mid.y} textAnchor="middle" dominantBaseline="central" className="fill-ink text-[11px] font-semibold">{band.grade}</text>
            </g>
          )
        })}
        {[...new Set(cuts.slice(1, -1))].map(cut => {
          const p = point(angle(cut), R + STROKE / 2 + 10)
          return <text key={cut} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" className="fill-muted text-[10px]">{cut}</text>
        })}
        <text x={CX - R} y={CY + 18} textAnchor="middle" className="fill-muted text-[11px]">{min}</text>
        <text x={CX + R} y={CY + 18} textAnchor="middle" className="fill-muted text-[11px]">{max}</text>
        {!isNew && (
          <circle cx={marker.x} cy={marker.y} r={9} fill="var(--text-primary)" stroke="var(--bg-surface)" strokeWidth={2} />
        )}
        <text x={CX} y={CY - 26} textAnchor="middle" className="fill-ink text-[44px] font-bold">{isNew ? '—' : value}</text>
        <text x={CX} y={CY} textAnchor="middle" className="fill-muted text-[14px] font-medium">
          {isNew ? t('UI_BAND_NEW') : `${String(score.Grade)} · ${bandLabel(String(score.Grade))}`}
        </text>
      </svg>
    </figure>
  )
}
