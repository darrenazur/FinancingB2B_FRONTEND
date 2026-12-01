import Link from 'next/link'
import { redirect } from 'next/navigation'
import { formatMonth } from '../../../components/business/display'
import ExposureTable, { type ExposureRow } from '../../../components/business/ExposureTable'
import MonthPicker from '../../../components/business/MonthPicker'
import ReportTable, { type ReportColumn } from '../../../components/business/ReportTable'
import { AgingChart, ExposureChart, LadderChart } from '../../../components/business/RiskCharts'
import PageHeader from '../../../components/PageHeader'
import StatCard from '../../../components/StatCard'
import { getBizSettings, getDashboard, getRiskLoans, getSchedule } from '../../../lib/api/business'
import { getCurrentUser } from '../../../lib/api/session'
import { aging, exposures, hhi, par30, share } from '../../../lib/business/risk'
import { formatMoney, manilaToday, sumMoney, toAmount } from '../../../lib/format'
import { can } from '../../../lib/permissions'
import { t } from '../../../lib/captions/t'

const LADDER_COLUMNS: ReportColumn[] = [
  { name: 'MonthLabel', label: 'UI_MONTH', kind: 'text' },
  { name: 'Principal', label: 'UI_PRINCIPAL', kind: 'money' },
  { name: 'Interest', label: 'UI_INTEREST', kind: 'money' },
  { name: 'Total', label: 'UI_TOTAL', kind: 'money', strong: true },
]
const SECTION = 'mb-8 rounded-2xl border border-line bg-surface p-6'
const ZERO = BigInt(0)

// Where the money is exposed: largest borrowers, late loans, and money coming back each month
export default async function RiskPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) redirect('/dashboard')

  const [loans, dashboard, schedule, settings] = await Promise.all([getRiskLoans(), getDashboard(), getSchedule(), getBizSettings()])
  const items = exposures(loans)
  const total = items.reduce((sum, item) => sum + item.principal, ZERO)
  const equity = sumMoney([dashboard?.Equity || '0'])
  const maxPortfolioPct = Number(settings.RISK_MAX_BORROWER_PORTFOLIO_PCT) || 0
  const maxEquityPct = Number(settings.RISK_MAX_BORROWER_EQUITY_PCT) || 0
  const topShare = (count: number) => items.slice(0, count).reduce((sum, item) => sum + item.principal, ZERO)
  const largest = items[0]?.principal ?? ZERO
  // Same over-limit rule as ExposureChart (portfolio % or equity % above its setting): change both together
  const allRows: ExposureRow[] = items.map((item, index) => {
    const pct = share(item.principal, total)
    const eqPct = share(item.principal, equity)
    return {
      rank: index + 1, partnerId: item.partnerId, name: item.name, loans: item.loans, amount: formatMoney(item.principal),
      portfolioPct: pct, equityPct: eqPct, daysLate: item.daysLate,
      over: (maxPortfolioPct > 0 && pct > maxPortfolioPct) || (maxEquityPct > 0 && eqPct > maxEquityPct),
    }
  })

  // Ladder: everything due before the start month in one first column, then the start month on (months with money only).
  // Start = ?from=YYYY-MM, else this month. Nothing is dropped, so the total is the same whatever the start.
  const thisMonth = manilaToday().slice(0, 7)
  const monthOf = (row: Record<string, string>) => (row.MonthStart ?? '').slice(0, 7)
  const start = from && /^\d{4}-\d{2}$/.test(from) ? from : thisMonth
  const scheduleMonths = [...new Set(schedule.map(monthOf).filter(Boolean))].sort()
  const firstLabel = start === thisMonth ? t('UI_RISK_PAST_DUE') : t('UI_RISK_DUE_BEFORE', { month: formatMonth(`${start}-01`) })
  const past = schedule.filter(row => monthOf(row) < start)
  const pastDue = { month: '', principal: sumMoney(past.map(row => row.PrincipalDue || '0')), interest: sumMoney(past.map(row => row.InterestDue || '0')) }
  const ahead = schedule.filter(row => monthOf(row) >= start)
    .sort((a, b) => (a.MonthStart ?? '').localeCompare(b.MonthStart ?? ''))
    .map(row => ({ month: row.MonthStart ?? '', principal: sumMoney([row.PrincipalDue || '0']), interest: sumMoney([row.InterestDue || '0']) }))
  const ladder = [pastDue, ...ahead].filter(m => m.principal + m.interest > ZERO)
  // Next 3 months always counts from this month, whatever the picker shows
  const next3 = sumMoney(schedule.filter(row => monthOf(row) >= thisMonth).sort((a, b) => monthOf(a).localeCompare(monthOf(b)))
    .slice(0, 3).flatMap(row => [row.PrincipalDue || '0', row.InterestDue || '0']))

  return (
    <>
      <Link href="/business" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline">
        {t('UI_BUSINESS')}
      </Link>
      <PageHeader title={t('UI_RISK')} description={t('UI_RISK_DESCRIPTION')} />

      <section className="mb-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label={t('UI_RISK_LARGEST')} value={`${share(largest, total)}%`} hint={t('UI_RISK_SHARE_HINT', { amount: formatMoney(largest), total: formatMoney(total) })} />
        <StatCard label={t('UI_RISK_LARGEST_EQUITY')} value={`${share(largest, equity)}%`} hint={t('UI_RISK_SHARE_HINT', { amount: formatMoney(largest), total: formatMoney(equity) })} />
        <StatCard label={t('UI_RISK_TOP5')} value={`${share(topShare(5), total)}%`} hint={t('UI_RISK_TOP10_HINT', { pct: String(share(topShare(10), total)) })} />
        <StatCard label={t('UI_RISK_HHI')} value={String(hhi(items, total))} hint={t('UI_RISK_HHI_HINT')} />
        <StatCard label={t('UI_RISK_PAR30')} value={`${par30(loans, total)}%`} hint={t('UI_RISK_PAR30_HINT')} />
        <StatCard label={t('UI_RISK_NEXT3')} value={formatMoney(next3)} hint={t('UI_RISK_NEXT3_HINT')} />
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_EXPOSURE')}</h2>
        <p className="mb-5 text-sm text-muted">{t('UI_RISK_EXPOSURE_NOTE', { maxPortfolio: String(maxPortfolioPct), maxEquity: String(maxEquityPct) })}</p>
        {items.length === 0
          ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p>
          : <>
              <ExposureChart items={items} total={total} equity={equity} maxPortfolioPct={maxPortfolioPct} maxEquityPct={maxEquityPct} />
              <ExposureTable rows={allRows} />
            </>}
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_AGING')}</h2>
        <p className="mb-5 text-sm text-muted">{t('UI_RISK_AGING_NOTE')}</p>
        <AgingChart buckets={aging(loans)} total={total} />
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_LADDER')}</h2>
        <p className="mb-5 text-sm text-muted">{t('UI_RISK_LADDER_NOTE')}</p>
        <div className="mb-5">
          <MonthPicker months={scheduleMonths.map(m => `${m}-01`)} value={from && start !== thisMonth ? start : ''}
            label="UI_RISK_LADDER_FROM" param="from" noneLabel="UI_THIS_MONTH" />
        </div>
        {ladder.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : <LadderChart months={ladder} firstLabel={firstLabel} />}
      </section>

      <ReportTable
        columns={LADDER_COLUMNS}
        keyOf={row => row.MonthLabel ?? ''}
        rows={ladder.map(m => ({
          MonthLabel: m.month ? formatMonth(m.month) : firstLabel,
          Principal: toAmount(m.principal),
          Interest: toAmount(m.interest),
          Total: toAmount(m.principal + m.interest),
        }))}
      />
    </>
  )
}
