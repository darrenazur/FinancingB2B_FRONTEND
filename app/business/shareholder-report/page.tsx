import Link from 'next/link'
import { redirect } from 'next/navigation'
import PageHeader from '../../../components/PageHeader'
import PrintButton from '../../../components/PrintButton'
import StatCard from '../../../components/StatCard'
import StatusBadge from '../../../components/StatusBadge'
import { ROW_BUTTON_NEUTRAL } from '../../../components/actions/rowButton'
import Dashboard from '../../../components/business/Dashboard'
import ProjectionCharts from '../../../components/business/ProjectionChart'
import { formatMonth, trimNumber } from '../../../components/business/display'
import { getBizRows, getBizSettings, getCollectionRate, getDashboard, getMonthlyReport, getProjectionInput, getRiskLoans, getSimSnapshots, getStatements, type ReportRow } from '../../../lib/api/business'
import { getCurrentUser } from '../../../lib/api/session'
import { project, type WhatIf } from '../../../lib/business/projection'
import { findBizResource } from '../../../lib/business/resources'
import { collectionRate, exposures, par30, share, stress } from '../../../lib/business/risk'
import {
  assessment, checks, planAssumptions, coverMonths, debtToEquity, gradeMix, monthGap, monthRange, openBankLoans, PLAN_LINES, PLAN_TOLERANCE_PCT, planMonths, planTotals, signed, total,
  type PlanStatus, type Tone,
} from '../../../lib/business/shareholder'
import { parseSnapshot } from '../../../lib/business/snapshot'
import { formatDate, formatMoney, manilaToday, sumMoney } from '../../../lib/format'
import { can } from '../../../lib/permissions'
import { t } from '../../../lib/captions/t'

const ZERO = BigInt(0)
const SECTION = 'mb-8 rounded-2xl border border-line bg-surface p-6 print:mb-3 print:rounded-lg print:p-3 print:break-inside-avoid'
const TITLE = 'mb-1 text-lg font-semibold text-ink print:text-base'
const NOTE = 'mb-5 text-sm text-muted print:mb-2'
const TH = 'whitespace-nowrap px-3 py-2 font-medium print:px-1.5 print:py-0.5'
const NUM = 'whitespace-nowrap px-3 py-2 text-right tabular-nums print:px-1.5 print:py-0.5'
const TD = 'px-3 py-2 print:px-1.5 print:py-0.5'
const HEADING = 'mb-4 text-xl font-semibold tracking-tight text-ink print:mb-2 print:text-base'
// Print only: a smaller root font shrinks every rem size with it; landscape when many months are shown
const PRINT_CSS = '@media print { html { font-size: 10.5px } }'
const PRINT_LANDSCAPE = '@media print { @page { size: A4 landscape } }'
const WIDE_MONTHS = 6
const SELECT = 'rounded-xl border border-[var(--border)] bg-surface px-4 py-2.5 text-base text-ink'
// Same as the Simulation page's empty what-if: every setting as it is
const NO_WHATIF: WhatIf = { monthsAhead: 0, feeType: 'PCT', feePct: '', feeAmt: '', avgLoan: '', termMonths: '', interestPct: '', monthlyLossPct: '', cash: [], funds: [], cbf: [], bank: [], risks: [], pay: [], emergency: [] }
const LOSS_PCTS = ['1', '3']
const BADGE: Record<Tone, { label: string; tone: 'good' | 'bad' | 'neutral' }> = {
  good: { label: 'UI_SHR_OK', tone: 'good' }, bad: { label: 'UI_SHR_OVER', tone: 'bad' }, neutral: { label: 'UI_SHR_INFO', tone: 'neutral' },
}
const PLAN_BADGE: Record<PlanStatus, { label: string; tone: 'good' | 'bad' }> = {
  on: { label: 'UI_SHR_PLAN_ON', tone: 'good' }, ahead: { label: 'UI_SHR_PLAN_AHEAD', tone: 'good' }, behind: { label: 'UI_SHR_PLAN_BEHIND', tone: 'bad' },
}
// The assessment's badge: a finding that is good, needs attention, or is only for information
const FINDING_BADGE: Record<Tone, { label: string; tone: 'good' | 'bad' | 'neutral' }> = {
  good: { label: 'UI_SHR_FINDING_GOOD', tone: 'good' }, bad: { label: 'UI_SHR_OVER', tone: 'bad' }, neutral: { label: 'UI_SHR_INFO', tone: 'neutral' },
}

const monthName = (month: string) => formatMonth(`${month}-01`)
const pct = (value: number) => t('UI_PCT_VALUE', { pct: String(Math.round(value * 100) / 100) })

// Condensed statements: flow lines get a total over the months, balances don't
interface Line { name: string; label: string; flow?: boolean; strong?: boolean }
const INCOME: Line[] = [
  { name: 'InterestIncome', label: 'UI_INTEREST_INCOME', flow: true },
  { name: 'TotalRevenue', label: 'UI_TOTAL_REVENUE', flow: true },
  { name: 'TotalExpenses', label: 'UI_TOTAL_EXPENSES', flow: true },
  { name: 'NetProfit', label: 'UI_NET_PROFIT', flow: true, strong: true },
]
const BALANCE: Line[] = [
  { name: 'Cash', label: 'UI_CASH_ON_HAND' },
  { name: 'Portfolio', label: 'UI_PORTFOLIO' },
  { name: 'TotalAssets', label: 'UI_TOTAL_ASSETS', strong: true },
  { name: 'TotalLiabilities', label: 'UI_TOTAL_LIABILITIES' },
  { name: 'EndingEquity', label: 'UI_ENDING_EQUITY', strong: true },
]
const CASH: Line[] = [
  { name: 'CashPrincipalCollected', label: 'UI_PRINCIPAL_COLLECTED', flow: true },
  { name: 'CashInterestCollected', label: 'UI_INTEREST_COLLECTED', flow: true },
  { name: 'CashInflows', label: 'UI_TOTAL_INFLOWS', flow: true, strong: true },
  { name: 'CashLoansReleased', label: 'UI_LOANS_RELEASED', flow: true },
  { name: 'CashOutflows', label: 'UI_TOTAL_OUTFLOWS', flow: true, strong: true },
  { name: 'EndingCash', label: 'UI_ENDING_CASH', strong: true },
]

function Comparative({ title, lines, rows }: { title: string; lines: Line[]; rows: ReportRow[] }) {
  return (
    <div className="mb-6 overflow-x-auto rounded-xl border border-line print:mb-3">
      <table className="w-full text-left text-sm">
        <caption className={`${TD} text-left text-base font-semibold text-ink`}>{title}</caption>
        <thead><tr className="text-muted">
          <th className={TH}>{t('UI_SHR_LINE')}</th>
          {rows.map(row => <th key={row.MonthStart} className={`${TH} text-right`}>{formatMonth(row.MonthStart ?? '')}</th>)}
          <th className={`${TH} text-right`}>{t('UI_TOTAL')}</th>
        </tr></thead>
        <tbody className="divide-y divide-line">
          {lines.map(line => (
            <tr key={line.name} className={line.strong ? 'font-semibold text-ink' : 'text-body'}>
              <td className={TD}>{t(line.label)}</td>
              {rows.map(row => <td key={row.MonthStart} className={NUM}>{formatMoney(row[line.name] || '0')}</td>)}
              <td className={NUM}>{line.flow ? formatMoney(total(rows, line.name)) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// A plain table: head = [label, right-aligned?]; strongLast bolds the last row (a total)
function Table({ head, rows, strongLast }: { head: [string, boolean?][]; rows: string[][]; strongLast?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-left text-sm">
        <thead><tr className="text-muted">
          {head.map(([label, right]) => <th key={label} className={`${TH} ${right ? 'text-right' : ''}`}>{label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((cells, r) => (
            <tr key={r} className={strongLast && r === rows.length - 1 ? 'font-semibold text-ink' : 'text-body'}>
              {cells.map((cell, c) => <td key={c} className={head[c]?.[1] ? NUM : TD}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Print only: label and value in three tight columns, in place of the big screen cards
function PrintFacts({ items }: { items: [string, string, string?][] }) {
  return (
    <dl className="hidden gap-x-6 gap-y-1.5 print:grid print:grid-cols-3">
      {items.map(([label, value, hint]) => (
        <div key={label} className="break-inside-avoid">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="font-semibold tabular-nums text-ink">{value}</dd>
          {hint && <dd className="text-xs text-muted">{hint}</dd>}
        </div>
      ))}
    </dl>
  )
}

// One printable report for shareholders and investors. Totals only: no borrower or investor names.
// ?from= and ?to= (YYYY-MM) choose the months; ?audience=investor leaves out the owner's own pay and capital;
// ?plan= is the saved simulation compared with the actual months (default: the newest).
export default async function ShareholderReportPage({ searchParams }: {
  searchParams: Promise<{ from?: string; to?: string; audience?: string; plan?: string }>
}) {
  const { from, to, audience, plan } = await searchParams
  const permissions = (await getCurrentUser())?.permissions ?? []
  // Its own permission, plus business.view: the API checks that one on every number this page reads
  if (!can(permissions, 'report.shareholder') || !can(permissions, 'business.view')) redirect('/dashboard')
  const investor = audience === 'investor'

  const cashCount = findBizResource('cash-count')
  const [statements, dashboard, settings, loans, collections, input, counts, snapshotRows, monthly] = await Promise.all([
    getStatements(), getDashboard(), getBizSettings(), getRiskLoans(), getCollectionRate(), getProjectionInput(),
    cashCount ? getBizRows(cashCount) : [], getSimSnapshots(), getMonthlyReport(),
  ])

  const header = (
    <>
      <Link href="/business" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline print:hidden">
        {t('UI_BUSINESS')}
      </Link>
      <PageHeader title={t('UI_SHR_TITLE')} description={t('UI_SHR_DESCRIPTION')} />
    </>
  )
  if (!dashboard || statements.length === 0) {
    return (
      <>
        {header}
        <p className="rounded-2xl border border-line bg-surface px-5 py-8 text-center text-muted">{t('UI_NO_RECORDS_YET')}</p>
      </>
    )
  }

  // Default start: the baseline month (RISK_VAR_START_YYYYMM); earlier months were moved from old records
  const startCode = String(Math.trunc(Number(settings.RISK_VAR_START_YYYYMM) || 202611))
  const baseline = `${startCode.slice(0, 4)}-${startCode.slice(4, 6)}`
  const range = monthRange(statements, from, to, baseline)
  const today = manilaToday()

  // Summary
  const items = exposures(loans)
  const outstanding = items.reduce((sum, item) => sum + item.principal, ZERO)
  const equity = sumMoney([dashboard.Equity || '0'])
  const debt = sumMoney([dashboard.BankDebt || '0', dashboard.InvestorDebt || '0'])
  const de = debtToEquity(debt, equity)
  const collection = collectionRate(collections, range.start)
  const shownCollection = collection.normal.filter(month => month.month.slice(0, 7) <= range.end)
  const due = shownCollection.reduce((sum, month) => sum + month.due, ZERO)
  const collected = shownCollection.reduce((sum, month) => sum + month.collected, ZERO)

  // Projection and what-ifs
  const result = project(input)
  const projected = result?.rows ?? []
  const lossRuns = LOSS_PCTS.map(lossPct => ({ lossPct, rows: project(input, { ...NO_WHATIF, monthlyLossPct: lossPct })?.rows ?? [] }))
  const endPortfolio = (rows: ReportRow[]) => rows[rows.length - 1]?.Portfolio || '0'
  const recovery = Number(settings.RISK_STRESS_RECOVERY_PCT) || 0
  const stressRows = stress(items, equity, debt, recovery, [1, 3, 5])

  // Funding
  const banks = openBankLoans(input.bankLoans)
  const cover = coverMonths(dashboard.OtherFunds || '0', input.bankLoans)
  const contracts = input.contracts.filter(row => row.Deleted !== '1' && row.Status !== 'PAID')
  const nextMaturity = contracts.map(row => row.MaturityDate ?? '').filter(Boolean).sort()[0] ?? ''

  // Owner's capital (internal copy only)
  const capital = sumMoney([dashboard.OwnCapital || '0'])
  const gain = equity - capital

  // Cash check: the latest count against the system's cash; only a count dated today can match today's figure
  const latest = counts.filter(row => !row.deleted)
    .sort((a, b) => (b.values.CountDate ?? '').localeCompare(a.values.CountDate ?? ''))[0]
  const computed = dashboard.CashOnHand || ''
  const cash = ((): { text: string; tone: Tone } => {
    if (!latest || !computed) return { text: t('UI_SHR_CASH_NONE'), tone: 'neutral' }
    const count = latest.values.Amount || '0'
    const values = { count: formatMoney(count), computed: formatMoney(computed), date: formatDate(latest.values.CountDate ?? '') }
    if (latest.values.CountDate !== today) return { text: t('UI_SHR_CASH_OLD', values), tone: 'neutral' }
    const gap = sumMoney([count]) - sumMoney([computed])
    return gap === ZERO
      ? { text: t('UI_SHR_CASH_MATCH', values), tone: 'good' }
      : { text: t('UI_SHR_CASH_GAP', { ...values, gap: formatMoney(gap) }), tone: 'bad' }
  })()

  // Plan vs actual and the assessment
  const snapshots = snapshotRows.map(parseSnapshot)
  const chosen = snapshots.find(item => item.id === plan) ?? snapshots[0]
  const compared = chosen?.result ? planMonths(chosen.result.simulated, monthly, range.start, range.end) : []
  const totals = compared.length > 0 ? planTotals(compared) : null
  const checkList = checks(dashboard, settings, items, cover)
  const findings = assessment(totals, checkList, projected, monthName)
  if (cash.tone === 'bad') findings.push({ text: cash.text, tone: 'bad' })
  // This month's actual is only so far (costs like pay and bank interest come later), so say so first
  const comparesThisMonth = compared.some(m => m.month === today.slice(0, 7))
  if (comparesThisMonth) findings.unshift({ text: t('UI_SHR_PLAN_IN_PROGRESS', { month: monthName(today.slice(0, 7)) }), tone: 'neutral' })
  const planStart = chosen?.result?.simulated[0]?.MonthStart ?? ''

  // Projections: the actual months from the start of the range, then the months ahead two ways, on one scale.
  // The plan's months set the horizon (cut to the months the live projection covers); with no plan, the next 12.
  const ymOf = (row: ReportRow) => (row.MonthStart ?? '').slice(0, 7)
  const portfolioOf = (row: ReportRow) => ({ month: ymOf(row), value: Number(row.Portfolio) || 0 })
  // Debt = bank + investors (CBF) at month end
  const debtOf = (row: ReportRow) => ({ month: ymOf(row), value: (Number(row.BankDebt) || 0) + (Number(row.InvestorDebt) || 0) })
  const actualRows = monthly.filter(row => ymOf(row) >= range.start).sort((a, b) => ymOf(a).localeCompare(ymOf(b)))
  const lastActual = ymOf(actualRows[actualRows.length - 1] ?? {})
  const projectedMonths = new Set(projected.map(ymOf))
  const planShown = (chosen?.result?.simulated ?? [])
    .filter(row => ymOf(row) > lastActual && projectedMonths.has(ymOf(row)))
    .sort((a, b) => ymOf(a).localeCompare(ymOf(b)))
  const horizon = new Set((planShown.length > 0 ? planShown : projected.slice(0, 12)).map(ymOf))
  const baseShown = projected.filter(row => horizon.has(ymOf(row)))
  // Capital at month end. Actual months: from the books. Projected rows carry the month's opening capital,
  // so add that month's profit and take off the loan principal paid (the same step the projection takes next)
  const capitalOf = (row: ReportRow, projected: boolean) => ({
    month: ymOf(row),
    value: (Number(row.Capital) || 0) + (projected
      ? (Number(row.NetProfit) || 0) - (Number(row.BankPrincipal) || 0) - (Number(row.InvestorPrincipal) || 0) : 0),
  })
  const lines = (rows: ReportRow[]) => ({
    capital: { actual: actualRows.map(row => capitalOf(row, false)), projected: rows.map(row => capitalOf(row, true)) },
    portfolio: { actual: actualRows.map(portfolioOf), projected: rows.map(portfolioOf) },
    debt: { actual: actualRows.map(debtOf), projected: rows.map(debtOf) },
  })
  const lastOf = (rows: ReportRow[]) => rows[rows.length - 1]
  const span = (rows: ReportRow[]) => ({ from: monthName(ymOf(rows[0])), to: monthName(ymOf(lastOf(rows))) })
  const chartFacts = (rows: ReportRow[]): [string, string][] => rows.length === 0 ? [] : [
    [t('UI_SHR_CHART_PROFIT', span(rows)), formatMoney(total(rows, 'NetProfit'))],
    [t('UI_SHR_CHART_END_PORTFOLIO', { month: monthName(ymOf(lastOf(rows))) }), formatMoney(lastOf(rows).Portfolio || '0')],
    [t('UI_SHR_CHART_END_DEBT', { month: monthName(ymOf(lastOf(rows))) }), formatMoney(sumMoney([lastOf(rows).BankDebt || '0', lastOf(rows).InvestorDebt || '0']))],
  ]
  const assumed = planAssumptions(chosen?.inputs?.whatIf, monthName)
  const projAssumptions = { interest: trimNumber(result?.assumptions.interestPct ?? '0'), utilization: trimNumber(result?.assumptions.utilizationPct ?? '0') }

  const money = (value?: string) => (value ? formatMoney(value) : '—')
  const summary: [string, string, string?][] = [
    [t('UI_PORTFOLIO'), money(dashboard.Portfolio)],
    [t('UI_TRUE_NET_EQUITY'), formatMoney(equity)],
    [t('UI_SHR_DE'), de === null ? '—' : `${de}x`,
      t('UI_SHR_DE_HINT', { bank: money(dashboard.BankDebt), investor: money(dashboard.InvestorDebt), equity: formatMoney(equity) })],
    [t('UI_SHR_NET_PROFIT_PERIOD'), formatMoney(total(range.rows, 'NetProfit')),
      t('UI_SHR_NET_PROFIT_HINT', { from: monthName(range.start), to: monthName(range.end) })],
    [t('UI_DEFAULT_RATE'), `${trimNumber(dashboard.DefaultPct || '0')}%`],
    [t('UI_RISK_COL_COLLECTED_PCT'), pct(share(collected, due)), t('UI_SHR_COLLECTED_HINT', { collected: formatMoney(collected), due: formatMoney(due) })],
  ]
  // Print only: the dashboard's key figures; its limits and status are in Critical status
  const current: [string, string][] = [
    [t('UI_ORIGINAL_CAPITAL'), money(dashboard.OwnCapital)],
    [t('UI_RETAINED_PROFIT'), money(dashboard.RetainedProfit)],
    [t('UI_CAPITAL'), money(dashboard.Capital)],
    [t('UI_PORTFOLIO'), money(dashboard.Portfolio)],
    [t('UI_CASH_ON_HAND'), dashboard.CashOnHand ? money(dashboard.CashOnHand) : t('UI_NO_OPENING_COUNT')],
    [t('UI_EMERGENCY_FUND_ONLY'), money(dashboard.EmergencyFund)],
    [t('UI_OTHER_FUNDS'), money(dashboard.OtherFunds)],
    [t('UI_BANK_DEBT_LEFT'), money(dashboard.BankDebt)],
    [t('UI_INVESTOR_DEBT'), money(dashboard.InvestorDebt)],
    [t('UI_UNPAID_DEFAULT_DEBT'), money(dashboard.OverduePrincipal)],
    [t('UI_OVERDUE_INTEREST'), money(dashboard.OverdueInterest)],
    [t('UI_UNPAID_LATE_FEES'), money(dashboard.UnpaidLateFees)],
  ]
  const owner: [string, string, string?][] = [
    [t('UI_ORIGINAL_CAPITAL'), formatMoney(capital)],
    [t('UI_SHR_OWNER_GAIN'), formatMoney(gain),
      t('UI_SHR_OWNER_GAIN_HINT', { equity: formatMoney(equity), capital: formatMoney(capital), gain: formatMoney(gain), pct: pct(share(gain, capital)) })],
    [t('UI_SHR_OWNER_PAY'), formatMoney(total(range.rows, 'OwnerSalary')), t('UI_SHR_NET_PROFIT_HINT', { from: monthName(range.start), to: monthName(range.end) })],
  ]

  return (
    <>
      <style>{PRINT_CSS}</style>
      {range.rows.length > WIDE_MONTHS && <style>{PRINT_LANDSCAPE}</style>}
      {header}
      <p className="mb-5 text-base font-medium text-ink print:mb-3">
        {t('UI_SHR_META', {
          from: monthName(range.start), to: monthName(range.end), date: formatDate(today),
          copy: investor ? 'UI_SHR_COPY_INVESTOR' : 'UI_SHR_COPY_INTERNAL',
        })}
      </p>

      <form className="mb-8 flex flex-wrap items-end gap-4 print:hidden">
        <label className="grid gap-1 text-sm text-body">{t('UI_FROM')}
          <select name="from" defaultValue={range.start} className={SELECT}>
            {range.all.map(month => <option key={month} value={month}>{monthName(month)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm text-body">{t('UI_TO')}
          <select name="to" defaultValue={range.end} className={SELECT}>
            {range.all.map(month => <option key={month} value={month}>{monthName(month)}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm text-body">{t('UI_SHR_AUDIENCE')}
          <select name="audience" defaultValue={investor ? 'investor' : 'internal'} className={SELECT}>
            <option value="internal">{t('UI_SHR_AUDIENCE_INTERNAL')}</option>
            <option value="investor">{t('UI_SHR_AUDIENCE_INVESTOR')}</option>
          </select>
        </label>
        {snapshots.length > 0 && (
          <label className="grid gap-1 text-sm text-body">{t('UI_SHR_PLAN_SELECT')}
            <select name="plan" defaultValue={chosen?.id} className={SELECT}>
              {snapshots.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )}
        <button type="submit" className={ROW_BUTTON_NEUTRAL}>{t('UI_SHOW')}</button>
        <PrintButton />
      </form>

      {range.end === today.slice(0, 7) && (
        <p className="mb-6 rounded-2xl border border-line bg-elevated px-5 py-3 text-sm text-body print:mb-3 print:py-1.5">
          {t('UI_SHR_IN_PROGRESS', { month: monthName(range.end) })}
        </p>
      )}

      <section className="mb-8 print:mb-3 print:break-inside-avoid">
        <h2 className={HEADING}>{t('UI_SHR_SUMMARY')}</h2>
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 print:hidden">
          {summary.map(([label, value, hint]) => <StatCard key={label} label={label} value={value} hint={hint} />)}
        </div>
        <PrintFacts items={summary} />
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_ASSESS')}</h2>
        <p className={NOTE}>{t('UI_SHR_ASSESS_NOTE', { pct: String(PLAN_TOLERANCE_PCT) })}</p>
        <ul className="space-y-2 print:space-y-1">
          {findings.map(finding => (
            <li key={finding.text} className="flex items-start gap-3 text-base text-body print:text-sm">
              <span className="shrink-0"><StatusBadge label={t(FINDING_BADGE[finding.tone].label)} tone={FINDING_BADGE[finding.tone].tone} /></span>
              <span>{finding.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={SECTION.replace(' print:break-inside-avoid', '')}>
        <h2 className={TITLE}>{t('UI_SHR_PAST')}</h2>
        <p className={NOTE}>{t('UI_SHR_PAST_NOTE')}</p>
        <Comparative title={t('UI_INCOME_STATEMENT')} lines={INCOME} rows={range.rows} />
        <Comparative title={t('UI_BALANCE_SHEET')} lines={BALANCE} rows={range.rows} />
        <Comparative title={t('UI_CASH_FLOW_STATEMENT')} lines={CASH} rows={range.rows} />
        <h3 className="mb-3 text-base font-semibold text-ink">{t('UI_SHR_COLLECTIONS')}</h3>
        <Table
          head={[[t('UI_MONTH')], [t('UI_RISK_COL_DUE'), true], [t('UI_RISK_COL_ON_TIME_PCT'), true], [t('UI_RISK_COL_COLLECTED_PCT'), true]]}
          rows={shownCollection.map(month => [formatMonth(month.month), formatMoney(month.due), pct(share(month.onTime, month.due)), pct(share(month.collected, month.due))])}
        />
      </section>

      <section className="mb-8 print:mb-3 print:break-inside-avoid">
        <h2 className={HEADING}>{t('UI_SHR_CURRENT')}</h2>
        <div className="print:hidden"><Dashboard data={dashboard} /></div>
        <PrintFacts items={current} />
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_CRITICAL')}</h2>
        <p className={NOTE}>{t('UI_SHR_CRITICAL_NOTE')}</p>
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-left text-sm">
            <thead><tr className="text-muted">
              <th className={TH}>{t('UI_SHR_CHECK')}</th>
              <th className={`${TH} text-right`}>{t('UI_SHR_NOW')}</th>
              <th className={`${TH} text-right`}>{t('UI_SHR_LIMIT')}</th>
              <th className={TH}>{t('UI_SHR_WORKING')}</th>
              <th className={TH}>{t('UI_STATUS')}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {checkList.map(check => (
                <tr key={check.label} className="text-body">
                  <td className={`${TD} font-medium text-ink`}>{check.label}</td>
                  <td className={NUM}>{check.value}</td>
                  <td className={NUM}>{check.limit}</td>
                  <td className={`${TD} text-muted`}>{check.formula}</td>
                  <td className={TD}><StatusBadge label={t(BADGE[check.tone].label)} tone={BADGE[check.tone].tone} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={SECTION.replace(' print:break-inside-avoid', '')}>
        <h2 className={TITLE}>{t('UI_SHR_PROJECTION')}</h2>
        <p className={NOTE}>{t('UI_SHR_PROJ_NOTE')}</p>
        {baseShown.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : (
          <ProjectionCharts charts={[
            {
              title: t('UI_SHR_CHART_ACTUAL'), ...lines(baseShown), facts: chartFacts(baseShown),
              after: <p className="mt-2 text-sm text-muted">{t('UI_SHR_CHART_ACTUAL_NOTE', projAssumptions)}</p>,
            },
            ...(planShown.length === 0 ? [] : [{
              title: t('UI_SHR_CHART_PLAN'), ...lines(planShown), facts: chartFacts(planShown),
              after: (
                <p className="mt-3 text-base font-medium text-ink">
                  {t('UI_SHR_PLAN_ADDS', {
                    ...span(planShown), month: monthName(ymOf(lastOf(planShown))),
                    profit: signed(total(planShown, 'NetProfit') - total(baseShown, 'NetProfit')),
                    portfolio: signed(sumMoney([lastOf(planShown).Portfolio || '0']) - sumMoney([lastOf(baseShown).Portfolio || '0'])),
                  })}
                </p>
              ),
            }]),
          ]} />
        )}

        <div className="mt-8 print:mt-4">
          {planShown.length === 0 ? <p className="text-base text-body">{t('UI_SHR_PLAN_NONE')}</p> : (
            <>
              <div className="mt-5 print:mt-3 print:break-inside-avoid">
                <h3 className="mb-2 text-base font-semibold text-ink">{t('UI_SHR_ASSUME')}</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-body">
                  {assumed.map(text => <li key={text}>{text}</li>)}
                  <li>{t('UI_SHR_ASSUME_BASE')}</li>
                </ul>
              </div>
              <div className="mt-5 print:mt-3">
                <h3 className="mb-3 text-base font-semibold text-ink">{t('UI_SHR_PLAN_TABLE')}</h3>
                <Table
                  head={[[t('UI_MONTH')], [t('UI_PORTFOLIO'), true], [t('UI_GROSS_PROFIT'), true], [t('UI_PROCESSING_FEES'), true], [t('UI_NET_PROFIT'), true],
                    [t('UI_NET_CASH_FLOW'), true], [t('UI_BANK_DEBT_LEFT'), true], [t('UI_INVESTOR_DEBT'), true]]}
                  rows={planShown.map(row => [monthName(ymOf(row)), formatMoney(row.Portfolio || '0'), formatMoney(row.InterestIncome || '0'),
                    formatMoney(row.ProcessingFees || '0'), formatMoney(row.NetProfit || '0'), formatMoney(row.NetCashFlow || '0'),
                    formatMoney(row.BankDebt || '0'), formatMoney(row.InvestorDebt || '0')])}
                />
              </div>
            </>
          )}
        </div>
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_PLAN')}</h2>
        {!chosen ? <p className="text-base text-body">{t('UI_SHR_PLAN_NONE')}</p> : (
          <>
            <p className={NOTE}>
              {t('UI_SHR_PLAN_NOTE', {
                base: chosen.baseMonth ? formatMonth(chosen.baseMonth) : '—', pct: String(PLAN_TOLERANCE_PCT),
              })}
            </p>
            {!totals ? (
              <p className="text-base text-body">{t('UI_SHR_PLAN_NO_MONTHS', { month: planStart ? formatMonth(planStart) : '—' })}</p>
            ) : (
              <>
                {comparesThisMonth && (
                  <p className="mb-3 text-sm text-body">{t('UI_SHR_PLAN_IN_PROGRESS', { month: monthName(today.slice(0, 7)) })}</p>
                )}
                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full text-left text-sm">
                    <caption className={`${TD} text-left text-base font-semibold text-ink`}>
                      {t('UI_SHR_PLAN_PERIOD', { from: monthName(compared[0].month), to: monthName(compared[compared.length - 1].month) })}
                    </caption>
                    <thead><tr className="text-muted">
                      <th className={TH}>{t('UI_SHR_LINE')}</th>
                      <th className={`${TH} text-right`}>{t('UI_SHR_PLAN_COL')}</th>
                      <th className={`${TH} text-right`}>{t('UI_SHR_ACTUAL')}</th>
                      <th className={`${TH} text-right`}>{t('UI_SHR_DIFF')}</th>
                      <th className={`${TH} text-right`}>{t('UI_SHR_DIFF_PCT')}</th>
                      <th className={TH}>{t('UI_STATUS')}</th>
                    </tr></thead>
                    <tbody className="divide-y divide-line">
                      {totals.map(row => (
                        <tr key={row.line.name} className="text-body">
                          <td className={`${TD} font-medium text-ink`}>{t(row.line.label)}</td>
                          <td className={NUM}>{formatMoney(row.plan)}</td>
                          <td className={NUM}>{formatMoney(row.actual)}</td>
                          <td className={NUM}>{signed(row.gap)}</td>
                          <td className={NUM}>{row.gapPct === null ? '—' : `${row.gapPct > 0 ? '+' : ''}${pct(row.gapPct)}`}</td>
                          <td className={TD}><StatusBadge label={t(PLAN_BADGE[row.status].label)} tone={PLAN_BADGE[row.status].tone} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-sm text-muted">{t('UI_SHR_PLAN_TOTAL_NOTE')}</p>
                {compared.length > 1 && (
                  <div className="mt-5">
                    <h3 className="mb-3 text-base font-semibold text-ink">{t('UI_SHR_PLAN_MONTHLY')}</h3>
                    <Table
                      head={[[t('UI_MONTH')], ...PLAN_LINES.map((line): [string, boolean] => [t(line.label), true])]}
                      rows={compared.map(m => [monthName(m.month), ...PLAN_LINES.map(line => signed(monthGap(m, line)))])}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_WHATIF')}</h2>
        <p className={NOTE}>{t('UI_SHR_WHATIF_NOTE', { recovery: String(recovery) })}</p>
        <Table
          head={[[t('UI_RISK_STRESS_SCENARIO')], [t('UI_RISK_STRESS_LOST'), true], [t('UI_RISK_STRESS_EQUITY_AFTER'), true],
            [t('UI_RISK_STRESS_EQUITY_LOST'), true], [t('UI_RISK_STRESS_DE'), true]]}
          rows={stressRows.map(row => [t('UI_RISK_STRESS_TOP', { count: String(row.count) }), formatMoney(row.lost), formatMoney(row.equityAfter),
            `${row.equityLostPct}%`, row.debtToEquity === null ? '—' : `${row.debtToEquity}x`])}
        />
        {projected.length > 0 && (
          <div className="mt-5">
            <Table
              head={[[t('UI_RISK_STRESS_SCENARIO')], [t('UI_SHR_WHATIF_PROFIT', { months: String(projected.length) }), true], [t('UI_SHR_WHATIF_PORTFOLIO'), true]]}
              rows={[
                [t('UI_SHR_WHATIF_BASE'), formatMoney(total(projected, 'NetProfit')), formatMoney(endPortfolio(projected))],
                ...lossRuns.map(run => [t('UI_SHR_WHATIF_LOSS', { pct: run.lossPct }), formatMoney(total(run.rows, 'NetProfit')), formatMoney(endPortfolio(run.rows))]),
              ]}
            />
          </div>
        )}
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_FUNDING')}</h2>
        <p className={NOTE}>
          {contracts.length === 0 ? t('UI_SHR_CBF_NONE') : t('UI_SHR_CBF_SUMMARY', {
            count: String(contracts.length), amount: formatMoney(total(contracts, 'Amount')), date: nextMaturity ? formatDate(nextMaturity) : '—',
          })}
        </p>
        {banks.length > 0 && (
          <Table
            head={[[t('UI_BANK')], [t('UI_BALANCE'), true], [t('UI_MONTHLY_AMORTIZATION'), true]]}
            rows={[
              ...banks.map(row => [row.BankName ?? '', formatMoney(row.Balance || '0'), formatMoney(row.MonthlyAmortization || '0')]),
              [t('UI_TOTAL'), formatMoney(total(banks, 'Balance')), formatMoney(total(banks, 'MonthlyAmortization'))],
            ]}
            strongLast
          />
        )}
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_GRADES')}</h2>
        <p className={NOTE}>{t('UI_SHR_GRADES_NOTE', { par30: String(par30(loans, outstanding)) })}</p>
        <Table
          head={[[t('UI_GRADE')], [t('UI_RISK_MC_BORROWERS'), true], [t('UI_PRINCIPAL'), true], [t('UI_SHARE'), true]]}
          rows={gradeMix(items).map(row => [row.grade, String(row.borrowers), formatMoney(row.principal), pct(row.pct)])}
        />
      </section>

      {!investor && (
        <section className={SECTION}>
          <h2 className={TITLE}>{t('UI_SHR_OWNER')}</h2>
          <div className="mt-4 grid gap-5 sm:grid-cols-3 print:hidden">
            {owner.map(([label, value, hint]) => <StatCard key={label} label={label} value={value} hint={hint} />)}
          </div>
          <div className="mt-2"><PrintFacts items={owner} /></div>
        </section>
      )}

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_CASH_CHECK')}</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <StatusBadge label={t(BADGE[cash.tone].label)} tone={BADGE[cash.tone].tone} />
          <p className="text-base text-body">{cash.text}</p>
        </div>
      </section>

      <section className={SECTION}>
        <h2 className={TITLE}>{t('UI_SHR_NOTES')}</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-body">
          <li>{t('UI_SHR_NOTE_1')}</li>
          <li>{t('UI_SHR_NOTE_2')}</li>
          <li>{t('UI_SHR_NOTE_3', { month: monthName(baseline) })}</li>
          <li>{t('UI_SHR_NOTE_4')}</li>
          <li>{t('UI_SHR_NOTE_5')}</li>
        </ul>
      </section>
    </>
  )
}
