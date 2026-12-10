// Shareholder report (Business > Shareholder report): the sums and checks the page shows.
// Money stays BigInt in format.ts's scale, never a float. Limits come from the settings and the dashboard view.
import type { ReportRow } from '../api/business'
import { t } from '../captions/t'
import { formatMoney, sumMoney } from '../format'
import { share, type Exposure } from './risk'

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
