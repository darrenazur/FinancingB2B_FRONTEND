// Shareholder report (Business > Shareholder report): the sums and checks the page shows.
// Money stays BigInt in format.ts's scale, never a float. Limits come from the settings and the dashboard view.
import type { ReportRow } from '../api/business'
import { t } from '../captions/t'
import { formatMoney, sumMoney } from '../format'
import { share, type Exposure } from './risk'
import type { WhatIf } from './projection'

const ZERO = BigInt(0)
// The Backup fund should cover at least this many months of bank payments (owner's rule of thumb, Dec 2026)
export const MIN_COVER_MONTHS = 3

export type Tone = 'good' | 'bad' | 'neutral'
export interface Check { label: string; value: string; limit: string; formula: string; tone: Tone }

const ym = (row: ReportRow) => (row.MonthStart ?? '').slice(0, 7)
const isMonth = (value: string | undefined): value is string => !!value && /^\d{4}-\d{2}$/.test(value)
const pct = (value: number) => t('UI_PCT_VALUE', { pct: String(Math.round(value * 100) / 100) })
const num = (value: string | undefined) => Number(value) || 0

// The months to show, oldest first: ?from= and ?to= (YYYY-MM) when they are months on file,
// else from defaultFrom (or the oldest month) to the newest. A start after the end becomes the end.
export function monthRange(statements: ReportRow[], from: string | undefined, to: string | undefined, defaultFrom: string) {
  const all = [...new Set(statements.map(ym).filter(Boolean))].sort()
  const newest = all[all.length - 1] ?? ''
  const end = isMonth(to) && all.includes(to) ? to : newest
  const asked = isMonth(from) && all.includes(from) ? from : all.find(month => month >= defaultFrom) ?? all[0] ?? ''
  const start = asked > end ? end : asked
  const rows = statements.filter(row => ym(row) >= start && ym(row) <= end).sort((a, b) => ym(a).localeCompare(ym(b)))
  return { all, start, end, rows }
}

// One money column added up over the months shown
export const total = (rows: ReportRow[], name: string) => sumMoney(rows.map(row => row[name] || '0'))

// Debt ÷ equity to 2 decimals; null when equity is zero or less
export const debtToEquity = (debt: bigint, equity: bigint) => (equity > ZERO ? Number((debt * BigInt(100)) / equity) / 100 : null)

// Same rule as the projection: not deleted, not closed, balance left
export const openBankLoans = (rows: ReportRow[]) =>
  rows.filter(row => row.Deleted !== '1' && row.Closed !== '1' && sumMoney([row.Balance || '0']) > ZERO)

// Months of bank payments the other funds (Backup Amortization) cover; null when no bank payment is due
export function coverMonths(otherFunds: string, bankLoans: ReportRow[]) {
  const monthly = sumMoney(openBankLoans(bankLoans).map(row => row.MonthlyAmortization || '0'))
  return monthly > ZERO ? { months: Number((sumMoney([otherFunds || '0']) * BigInt(100)) / monthly) / 100, monthly } : null
}

// Money still out by credit grade, A first; grades with no borrower are left out
export function gradeMix(items: Exposure[]) {
  const all = items.reduce((sum, item) => sum + item.principal, ZERO)
  return ['A', 'B', 'C', 'D', 'E', 'NEW'].map(grade => {
    const group = items.filter(item => item.grade === grade)
    const principal = group.reduce((sum, item) => sum + item.principal, ZERO)
    return { grade, borrowers: group.length, principal, pct: share(principal, all) }
  }).filter(row => row.borrowers > 0)
}

// Every limit the business watches. d = the dashboard row, s = the settings.
// Utilization, default and emergency fund use the dashboard's own rules, so both pages agree.
export function checks(d: ReportRow, s: Record<string, string>, items: Exposure[], cover: ReturnType<typeof coverMonths>): Check[] {
  const portfolio = items.reduce((sum, item) => sum + item.principal, ZERO)
  const equity = sumMoney([d.Equity || '0'])
  const debt = sumMoney([d.BankDebt || '0', d.InvestorDebt || '0'])
  const largest = items[0]?.principal ?? ZERO
  const maxPortfolio = num(s.RISK_MAX_BORROWER_PORTFOLIO_PCT)
  const maxEquity = num(s.RISK_MAX_BORROWER_EQUITY_PCT)
  const de = debtToEquity(debt, equity)
  const divide = (a: string, b: string) => t('UI_SHR_DIVIDE', { a, b })

  return [
    {
      label: t('UI_UTILIZATION'), value: pct(num(d.UtilizationPct)), limit: t('UI_AT_MOST', { value: pct(num(d.MaxUtilizationPct)) }),
      formula: t('UI_SRC_UTILIZATION'), tone: num(d.UtilizationPct) > num(d.MaxUtilizationPct) ? 'bad' : 'good',
    },
    {
      label: t('UI_DEFAULT_RATE'), value: pct(num(d.DefaultPct)), limit: t('UI_AT_MOST', { value: pct(num(d.MaxDefaultPct)) }),
      formula: t('UI_SRC_DEFAULT'), tone: num(d.DefaultPct) > num(d.MaxDefaultPct) ? 'bad' : 'good',
    },
    {
      label: t('UI_EMERGENCY_FUND'), value: pct(num(d.FundPct)), limit: t('UI_SHR_AT_LEAST', { value: pct(num(d.MinEmergencyPct)) }),
      formula: t('UI_SRC_FUNDS'), tone: d.FundPct && num(d.FundPct) < num(d.MinEmergencyPct) ? 'bad' : 'good',
    },
    {
      label: t('UI_RISK_LARGEST'), value: pct(share(largest, portfolio)),
      limit: maxPortfolio ? t('UI_AT_MOST', { value: pct(maxPortfolio) }) : '—',
      formula: divide(formatMoney(largest), formatMoney(portfolio)),
      tone: maxPortfolio && share(largest, portfolio) > maxPortfolio ? 'bad' : 'good',
    },
    {
      label: t('UI_RISK_LARGEST_EQUITY'), value: pct(share(largest, equity)),
      limit: maxEquity ? t('UI_AT_MOST', { value: pct(maxEquity) }) : '—',
      formula: divide(formatMoney(largest), formatMoney(equity)),
      tone: maxEquity && share(largest, equity) > maxEquity ? 'bad' : 'good',
    },
    {
      label: t('UI_SHR_COVER'), value: cover ? t('UI_SHR_MONTHS_VALUE', { months: String(cover.months) }) : '—',
      limit: t('UI_SHR_AT_LEAST', { value: t('UI_SHR_MONTHS_VALUE', { months: String(MIN_COVER_MONTHS) }) }),
      formula: cover ? divide(formatMoney(d.OtherFunds || '0'), formatMoney(cover.monthly)) : '',
      tone: !cover ? 'neutral' : cover.months < MIN_COVER_MONTHS ? 'bad' : 'good',
    },
    {
      label: t('UI_SHR_DE'), value: de === null ? '—' : `${de}x`, limit: '—',
      formula: divide(formatMoney(debt), formatMoney(equity)), tone: de === null ? 'bad' : 'neutral',
    },
  ]
}

// Plan vs actual: a saved simulation (Business > Simulation > Snapshots) against the monthly business report (BIZMONTHLY_VW).
// Both have the same columns, since the projection is worked out from that report.
// A line within this many % of its plan counts as on plan (owner's choice, Dec 2026)
export const PLAN_TOLERANCE_PCT = 5

export interface PlanLine { name: string; label: string; flow: boolean; better: 'up' | 'down' }
export const PLAN_LINES: PlanLine[] = [
  { name: 'Portfolio', label: 'UI_PORTFOLIO', flow: false, better: 'up' },
  { name: 'InterestIncome', label: 'UI_INTEREST_INCOME', flow: true, better: 'up' },
  { name: 'ProcessingFees', label: 'UI_PROCESSING_FEES', flow: true, better: 'up' },
  { name: 'TotalCosts', label: 'UI_TOTAL_COSTS', flow: true, better: 'down' },
  { name: 'NetProfit', label: 'UI_NET_PROFIT', flow: true, better: 'up' },
  { name: 'NetCashFlow', label: 'UI_NET_CASH_FLOW', flow: true, better: 'up' },
]

// Money text as saved, or 0 when missing (an older snapshot without that column)
const amount = (value: string | undefined) => (value && /^-?\d+(\.\d+)?$/.test(value) ? value : '0')

export interface PlanMonth { month: string; plan: ReportRow; actual: ReportRow }

// The months in start..end (YYYY-MM) that have both a plan and an actual, oldest first
export function planMonths(simulated: ReportRow[], actual: ReportRow[], start: string, end: string): PlanMonth[] {
  const byMonth = new Map(actual.map(row => [ym(row), row]))
  return simulated
    .filter(row => ym(row) >= start && ym(row) <= end && byMonth.has(ym(row)))
    .sort((a, b) => ym(a).localeCompare(ym(b)))
    .map(row => ({ month: ym(row), plan: row, actual: byMonth.get(ym(row)) as ReportRow }))
}

export type PlanStatus = 'on' | 'ahead' | 'behind'
export interface PlanGap { line: PlanLine; plan: bigint; actual: bigint; gap: bigint; gapPct: number | null; status: PlanStatus }

// gap = actual - plan; gapPct = gap ÷ |plan| × 100 (null when the plan is 0). Lower is better for costs.
export function planGap(line: PlanLine, plan: bigint, actual: bigint): PlanGap {
  const gap = actual - plan
  const base = plan < ZERO ? -plan : plan
  const gapPct = base > ZERO ? Number((gap * BigInt(10000)) / base) / 100 : null
  const off = gapPct === null ? gap !== ZERO : Math.abs(gapPct) > PLAN_TOLERANCE_PCT
  const better = line.better === 'up' ? gap > ZERO : gap < ZERO
  return { line, plan, actual, gap, gapPct, status: !off ? 'on' : better ? 'ahead' : 'behind' }
}

// The whole period: flows added up over the months, the portfolio as of the last month
export function planTotals(months: PlanMonth[]): PlanGap[] {
  const last = months[months.length - 1]
  return PLAN_LINES.map(line => line.flow
    ? planGap(line, sumMoney(months.map(m => amount(m.plan[line.name]))), sumMoney(months.map(m => amount(m.actual[line.name]))))
    : planGap(line, sumMoney([amount(last?.plan[line.name])]), sumMoney([amount(last?.actual[line.name])])))
}

// One month's difference for a line (actual - plan)
export const monthGap = (m: PlanMonth, line: PlanLine) => sumMoney([amount(m.actual[line.name])]) - sumMoney([amount(m.plan[line.name])])

// Money with its sign: + more, - less
export const signed = (value: bigint) => (value > ZERO ? `+${formatMoney(value)}` : formatMoney(value))

export interface Finding { text: string; tone: Tone }

// The automatic assessment: fixed rules over the numbers already in the report, no person and no AI.
// 1) each line off plan by more than PLAN_TOLERANCE_PCT, then the lines on plan in one sentence
// 2) each critical check over its limit (or one sentence that all are within)
// 3) projected months that can't reach their cash quota even lending more (QuotaStatus SHORT)
export function assessment(totals: PlanGap[] | null, checkList: Check[], projected: ReportRow[], monthName: (month: string) => string): Finding[] {
  const findings: Finding[] = []
  if (!totals) findings.push({ text: t('UI_SHR_ASSESS_NO_PLAN'), tone: 'neutral' })
  else {
    for (const row of totals.filter(item => item.status !== 'on')) {
      findings.push({
        text: t(row.status === 'ahead' ? 'UI_SHR_ASSESS_AHEAD' : 'UI_SHR_ASSESS_BEHIND', {
          line: t(row.line.label), gap: formatMoney(row.gap < ZERO ? -row.gap : row.gap),
          pct: row.gapPct === null ? '—' : pct(Math.abs(row.gapPct)), actual: formatMoney(row.actual), plan: formatMoney(row.plan),
        }),
        tone: row.status === 'ahead' ? 'good' : 'bad',
      })
    }
    const on = totals.filter(item => item.status === 'on').map(item => t(item.line.label))
    if (on.length > 0) findings.push({ text: t('UI_SHR_ASSESS_ON', { pct: String(PLAN_TOLERANCE_PCT), lines: on.join(', ') }), tone: 'good' })
  }

  const over = checkList.filter(check => check.tone === 'bad')
  if (over.length === 0) findings.push({ text: t('UI_SHR_ASSESS_CHECKS_OK'), tone: 'good' })
  for (const check of over) findings.push({ text: t('UI_SHR_ASSESS_CHECK', { label: check.label, value: check.value, limit: check.limit }), tone: 'bad' })

  if (projected.length > 0) {
    const short = projected.filter(row => row.QuotaStatus === 'SHORT')
    findings.push(short.length === 0
      ? { text: t('UI_SHR_ASSESS_QUOTA_OK'), tone: 'good' }
      : {
        text: t('UI_SHR_ASSESS_SHORT', { count: String(short.length), months: String(projected.length), list: short.map(row => monthName(ym(row))).join(', ') }),
        tone: 'bad',
      })
  }
  return findings
}

// What a plan assumes, in plain words, from the what-ifs it was made with. No names: a staff member is "a staff member".
// Same values in several months read as one sentence with the months listed.
export function planAssumptions(whatIf: WhatIf | undefined, monthName: (month: string) => string): string[] {
  if (!whatIf) return []
  const out: string[] = []
  const money = (value: string | undefined) => (value && /^-?\d+(\.\d+)?$/.test(value) && Number(value) !== 0 ? formatMoney(value) : '')
  const months = (list: string[]) => list.map(monthName).join(', ')
  // Items with the same key, in month order, as [first item, its months]
  const group = <T extends { month: string }>(items: T[], key: (item: T) => string) => {
    const groups = new Map<string, { item: T; months: string[] }>()
    for (const item of [...items].sort((a, b) => a.month.localeCompare(b.month))) {
      const entry = groups.get(key(item))
      if (entry) entry.months.push(item.month)
      else groups.set(key(item), { item, months: [item.month] })
    }
    return [...groups.values()]
  }

  if (whatIf.feeType === 'PCT' && num(whatIf.feePct) > 0) out.push(t('UI_SHR_ASSUME_FEE_PCT', { pct: whatIf.feePct }))
  if (whatIf.feeType === 'AMT' && money(whatIf.feeAmt)) out.push(t('UI_SHR_ASSUME_FEE_AMT', { amount: money(whatIf.feeAmt) }))
  if (num(whatIf.interestPct) > 0) out.push(t('UI_SHR_ASSUME_INTEREST', { pct: whatIf.interestPct }))
  if (num(whatIf.monthlyLossPct) > 0) out.push(t('UI_SHR_ASSUME_LOSS', { pct: whatIf.monthlyLossPct }))
  for (const item of whatIf.cash) if (money(item.amount)) out.push(t('UI_SHR_ASSUME_CASH', { amount: money(item.amount), month: monthName(item.month) }))
  for (const item of whatIf.funds) if (money(item.amount)) out.push(t('UI_SHR_ASSUME_FUNDS', { amount: money(item.amount), month: monthName(item.month) }))
  for (const { item, months: list } of group(whatIf.cbf.filter(c => money(c.amount)), c => `${c.amount}|${c.ratePct}|${c.months}`)) {
    out.push(t('UI_SHR_ASSUME_CBF', { amount: money(item.amount), rate: item.ratePct || '0', months: String(item.months), list: months(list) }))
  }
  for (const item of whatIf.bank) {
    if (money(item.amount)) out.push(t('UI_SHR_ASSUME_BANK', { amount: money(item.amount), rate: item.ratePct || '0', months: String(item.months), month: monthName(item.month) }))
  }
  for (const item of whatIf.emergency) {
    if (money(item.amount)) out.push(t('UI_SHR_ASSUME_EMERGENCY', { amount: money(item.amount), month: monthName(item.month) }))
  }
  for (const { item, months: list } of group(whatIf.risks, r => `${r.dropPct}|${r.lossPct}`)) {
    out.push(t('UI_SHR_ASSUME_RISK', { list: months(list), drop: item.dropPct || '0', loss: item.lossPct || '0' }))
  }
  for (const item of whatIf.pay) {
    out.push(item.who === 'OWNER'
      ? t('UI_SHR_ASSUME_PAY_OWNER', { amount: money(item.fixed) || formatMoney('0'), month: monthName(item.month) })
      : t('UI_SHR_ASSUME_PAY_STAFF', { amount: money(item.fixed) || formatMoney('0'), pct: item.commissionPct || '0', month: monthName(item.month) }))
  }
  return out
}
