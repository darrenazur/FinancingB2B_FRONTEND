import type { ScoreRow } from '../../lib/api/financing'
import { formatMoney } from '../../lib/format'
import { n, num, scoreFactors, scoreReasons, toScale, trendLabel } from '../../lib/credit/score'
import ScoreGauge from '../credit/ScoreGauge'
import { t } from '../../lib/captions/t'

// The working behind a credit score: what costs the most points, one row per factor with its formula, points and
// a bar, then how the adjustments, KPI, final score, the 300-1000 credit score, grade and suggested max follow.
// Every number comes from PARTNERSCORE_VW, including the settings it used (Business > Settings, SCORE_...).
export default function ScoreBreakdown({ score }: { score: ScoreRow }) {
  const isNew = num(score.IsNew) === 1
  const kpiRated = num(score.KpiRated)
  const due = num(score.DueInstallments)
  const kw = num(score.KpiWeightPct)
  const factors = scoreFactors(score)
  const reasons = scoreReasons(score)

  const results: { label: string; working: string; value: string }[] = [
    {
      label: t('UI_PERFORMANCE'),
      working: isNew
        ? t('UI_SCORE2_NEW_LINE', { prior: n(score.PriorScore) })
        : [
            t('UI_SCORE2_RAW_LINE', { total: n(score.RawPerformance) }),
            num(score.RawPerformance) < num(score.PriorScore)
              ? t('UI_SCORE2_SHRINK_SKIP_LINE', { raw: n(score.RawPerformance), prior: n(score.PriorScore) })
              : t('UI_SCORE2_SHRINK_LINE', { n: n(due), raw: n(score.RawPerformance), k: n(score.ShrinkK), prior: n(score.PriorScore), shrunk: n(score.ShrunkPerformance) }),
            t('UI_SCORE2_DEDUCT_LINE', { ext: n(score.ExtPenalty), link: n(score.LinkPenalty), perf: n(score.PerformanceScore) }),
          ].join(' · '),
      value: n(score.PerformanceScore),
    },
    {
      label: t('UI_KPI_SCORE'),
      working: kpiRated > 0
        ? t('UI_SCORE_W_KPI', { avg: n(score.KpiAverage), count: kpiRated })
        : t('UI_SCORE_KPI_NONE_LINE'),
      value: kpiRated > 0 ? n(score.KpiScore) : '—',
    },
    {
      label: t('UI_FINAL_SCORE'),
      working: kpiRated > 0
        ? [
            t('UI_SCORE2_KPI_WEIGHT_LINE', { n: n(due), max: n(score.KpiMaxPct), min: n(score.KpiMinPct), used: n(Math.min(due, num(score.KpiFullN))), full: n(score.KpiFullN), kw: n(kw) }),
            t('UI_SCORE2_FINAL_LINE', { perf: n(score.PerformanceScore), pw: n(100 - kw), kpi: n(score.KpiScore), kw: n(kw), final: n(score.FinalScore) }),
          ].join(' · ')
        : t('UI_SCORE2_FINAL_PERF_ONLY', { final: n(score.FinalScore) }),
      value: n(score.FinalScore),
    },
    {
      label: t('UI_CREDIT_SCORE'),
      working: t('UI_SCORE_SCALE_LINE', {
        min: n(score.ScaleMin), max: n(score.ScaleMax), final: n(score.FinalScore),
        step: n((num(score.ScaleMax) - num(score.ScaleMin)) / 100), score: String(score.CreditScore),
      }),
      value: String(score.CreditScore),
    },
    {
      label: t('UI_GRADE'),
      working: num(score.HasWriteOff) === 1
        ? t('UI_SCORE_WRITEOFF_LINE')
        : isNew
          ? t('UI_SCORE_GRADE_NEW_LINE')
          : t('UI_SCORE_W_GRADE', { a: toScale(score, score.GradeA), b: toScale(score, score.GradeB), c: toScale(score, score.GradeC), d: toScale(score, score.GradeD) }),
      value: String(score.Grade) === 'NEW' ? t('UI_GRADE_NEW') : String(score.Grade),
    },
    {
      label: t('UI_SUGGESTED_MAX'),
      working: isNew
        ? t('UI_SCORE_W_MAX_NEW')
        : t('UI_SCORE_W_MAX', {
            baseLabel: score.BiggestPaidLoan ? t('UI_BIGGEST_FULLY_PAID_LOAN') : t('UI_STARTING_AMOUNT'),
            base: formatMoney(String(score.BiggestPaidLoan ?? score.StartLimit ?? '0')),
            mult: n(score.Multiplier), grade: String(score.Grade),
          }),
      value: formatMoney(String(score.SuggestedMax ?? '0')),
    },
  ]

  return (
    <div className="flex flex-col gap-3">
      <ScoreGauge score={score} />
      {!isNew && (
        <div className="rounded-xl border border-line bg-elevated/40 px-4 py-3 text-base text-body">
          <p className="font-semibold text-ink">{t('UI_SCORE_COSTS')}</p>
          <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-5">
            {(reasons.length > 0 ? reasons : [t('UI_REASON_NONE')]).map(line => <li key={line}>{line}</li>)}
          </ul>
          <p className="mt-2 text-sm text-muted">
            {t('UI_SCORE_TREND')}{': '}{trendLabel(score.Trend)}
            {score.Trend ? ` · ${t('UI_SCORE2_TREND_LINE', { recent: n(score.RecentOnTimePct), months: n(score.TrendMonths), older: n(score.OlderOnTimePct) })}` : ''}
          </p>
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[640px] text-left text-base">
          <thead className="bg-elevated text-sm uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2.5 font-semibold">{t('UI_FACTOR')}</th>
              <th className="px-4 py-2.5 font-semibold">{t('UI_HOW_IT_IS_COUNTED')}</th>
              <th className="px-4 py-2.5 text-right font-semibold">{t('UI_POINTS')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {!isNew && factors.map(factor => (
              <tr key={factor.label}>
                <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">{factor.label}</td>
                <td className="px-4 py-3 text-body">{factor.working}</td>
                <td className="w-40 px-4 py-3">
                  <p className="text-right font-semibold text-ink">{n(factor.points)}<span className="font-normal text-muted"> / {n(factor.max)}</span></p>
                  <div className="mt-1.5 h-1.5 rounded-full bg-elevated">
                    <div className="h-1.5 rounded-full bg-accent" style={{ width: `${factor.max > 0 ? Math.min(100, (factor.points / factor.max) * 100) : 0}%` }} />
                  </div>
                </td>
              </tr>
            ))}
            {results.map(result => (
              <tr key={result.label} className="bg-elevated/40">
                <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">{result.label}</td>
                <td className="px-4 py-3 text-body">{result.working}</td>
                <td className="px-4 py-3 text-right font-semibold text-ink">{result.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-body">{t('UI_SCORE2_RECENCY', { half: n(score.HalfLife) })}</p>
      <p className="text-sm text-muted">{t('UI_SCORE_SETTINGS_NOTE')}</p>
    </div>
  )
}
