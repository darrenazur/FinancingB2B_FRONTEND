import type { ScoreRow } from '../api/financing'
import { formatMoney } from '../format'
import { t } from '../captions/t'

// Numbers from PARTNERSCORE_VW, shown without trailing zeros (40.00 -> 40, 13.33 stays)
export const num = (value: number | string | null | undefined) => Number(value ?? 0)
export const n = (value: number | string | null | undefined) => String(Number(num(value).toFixed(2)))

// A 0-100 cutoff on the 300-1000 scale people see (same formula as CreditScore in the view)
export const toScale = (row: ScoreRow, value: number | string | null | undefined) =>
  String(Math.round(num(row.ScaleMin) + num(value) * (num(row.ScaleMax) - num(row.ScaleMin)) / 100))

// The factors that cost the most points, biggest first (at most 3), each with its caption
export function scoreReasons(row: ScoreRow): string[] {
  const lost: [string, number, Record<string, string>?][] = [
    ['UI_REASON_THIN', num(row.ShrinkEffect), { n: String(row.DueInstallments) }],
    ['UI_REASON_ONTIME', num(row.LostOnTime)],
    ['UI_REASON_LATENESS', num(row.LostLateness)],
    ['UI_REASON_OVERDUE', num(row.LostOverdue)],
    ['UI_REASON_PENALTY', num(row.LostPenalty)],
    ['UI_REASON_PAIDLOANS', num(row.LostPaidLoans)],
    ['UI_REASON_TENURE', num(row.LostTenure)],
    ['UI_REASON_CAPACITY', num(row.LostCapacity)],
    ['UI_REASON_EXTENSION', num(row.ExtPenalty)],
    ['UI_REASON_LINKED', num(row.LinkPenalty)],
  ]
  return lost
    .filter(([, pts]) => pts >= 0.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([key, pts, extra]) => t(key, { pts: n(pts), ...extra }))
}

export function trendLabel(trend: unknown) {
  if (trend === 'UP') return t('UI_TREND_UP')
  if (trend === 'DOWN') return t('UI_TREND_DOWN')
  if (trend === 'FLAT') return t('UI_TREND_FLAT')
  return t('UI_TREND_NONE')
}

export interface ScoreFactor {
  label: string
  working: string
  points: number
  max: number
}

// One row per factor with its working, points and the most it can earn
export function scoreFactors(row: ScoreRow): ScoreFactor[] {
  return [
    { label: t('UI_FACTOR_ON_TIME'), working: t('UI_SCORE2_ONTIME_LINE', { rate: n(row.OnTimePct), w: n(row.WOnTime), pts: n(row.PtsOnTime) }), points: num(row.PtsOnTime), max: num(row.WOnTime) },
    { label: t('UI_FACTOR_LATENESS'), working: t('UI_SCORE2_LATENESS_LINE', { avg: n(row.AvgDaysLate), w: n(row.WLateness), zero: n(row.LateDaysZero), pts: n(row.PtsLateness) }), points: num(row.PtsLateness), max: num(row.WLateness) },
    { label: t('UI_FACTOR_OVERDUE'), working: t('UI_SCORE2_OVERDUE_LINE', { days: n(row.OverdueDays), w: n(row.WOverdue), pts: n(row.PtsOverdue) }), points: num(row.PtsOverdue), max: num(row.WOverdue) },
    { label: t('UI_FACTOR_PENALTIES'), working: t('UI_SCORE2_PENALTY_LINE', { count: n(row.Penalties), w: n(row.WPenalty), each: n(row.PenaltyEach), pts: n(row.PtsPenalty) }), points: num(row.PtsPenalty), max: num(row.WPenalty) },
    { label: t('UI_FACTOR_PAID_LOANS'), working: t('UI_SCORE2_PAID_LINE', { paid: n(row.PaidLoans), full: n(row.PaidLoansFull), w: n(row.WPaidLoans), pts: n(row.PtsPaidLoans) }), points: num(row.PtsPaidLoans), max: num(row.WPaidLoans) },
    { label: t('UI_FACTOR_TENURE'), working: t('UI_SCORE2_TENURE_LINE', { months: n(row.TenureMonths), full: n(row.TenureFull), w: n(row.WTenure), pts: n(row.PtsTenure) }), points: num(row.PtsTenure), max: num(row.WTenure) },
    {
      label: t('UI_FACTOR_CAPACITY'),
      working: t('UI_SCORE2_CAPACITY_LINE', {
        out: formatMoney(String(row.Outstanding ?? '0')),
        base: formatMoney(String(row.BiggestPaidLoan ?? row.StartLimit ?? '0')),
        ratio: n(row.CapacityRatio), full: n(row.CapRatioFull), zero: n(row.CapRatioZero),
        loans: n(row.OpenLoans), extra: n(row.CapExtraLoan), w: n(row.WCapacity), pts: n(row.PtsCapacity),
      }),
      points: num(row.PtsCapacity), max: num(row.WCapacity),
    },
  ]
}

// The word for a grade on the 300-1000 scale (A Excellent ... E Very poor, NEW for nothing due yet)
export const bandLabel = (grade: string) => t(`UI_BAND_${grade === 'NEW' ? 'NEW' : grade}`)
