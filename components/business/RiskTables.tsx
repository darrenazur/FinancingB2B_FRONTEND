'use client'

import DataTable, { type Column } from '../table/DataTable'
import { t } from '../../lib/captions/t'

// The Risk page's tables on the shared DataTable: search, filters and sort run in the browser over every row.
// Each table keeps its own saved view (viewKey), since they share one page. Rows come in display-ready from the
// server page: money as text plus a number to sort by, so nothing here re-computes a figure.
const byNumber = <Row,>(value: (row: Row) => number) => (a: Row, b: Row) => value(a) - value(b)
const pct = (value: number) => t('UI_PCT_VALUE', { pct: String(Math.round(value * 100) / 100) })
const OVER = 'font-semibold text-bad'

// ===== All borrowers =====
export interface BorrowerRow {
  rank: number; partnerId: number; name: string; grade: string; loans: number; amount: string; amountValue: number
  portfolioPct: number; equityPct: number; daysLate: number; over: boolean
}
const BORROWER_COLUMNS: Column<BorrowerRow>[] = [
  { key: 'rank', label: 'UI_NO', text: row => String(row.rank), compare: byNumber(row => row.rank), align: 'right' },
  { key: 'name', label: 'UI_PARTNER', text: row => row.name },
  { key: 'grade', label: 'UI_RISK_MC_GRADE', filter: 'select', text: row => row.grade },
  { key: 'loans', label: 'UI_LOANS', text: row => String(row.loans), compare: byNumber(row => row.loans), align: 'right' },
  { key: 'amount', label: 'UI_OUTSTANDING_PRINCIPAL', text: row => row.amount, compare: byNumber(row => row.amountValue), align: 'right' },
  { key: 'portfolioPct', label: 'UI_RISK_COL_PCT_PORTFOLIO', text: row => `${row.portfolioPct}%`, compare: byNumber(row => row.portfolioPct), align: 'right' },
  { key: 'equityPct', label: 'UI_RISK_COL_PCT_EQUITY', text: row => `${row.equityPct}%`, compare: byNumber(row => row.equityPct), align: 'right' },
  { key: 'daysLate', label: 'UI_RISK_COL_DAYS_LATE', text: row => String(row.daysLate), compare: byNumber(row => row.daysLate), align: 'right' },
  {
    key: 'status', label: 'UI_STATUS', filter: 'select',
    text: row => t(row.over ? 'UI_RISK_OVER_LIMIT' : 'UI_RISK_WITHIN_LIMIT'),
    render: row => <span className={row.over ? OVER : 'text-muted'}>{t(row.over ? 'UI_RISK_OVER_LIMIT' : 'UI_RISK_WITHIN_LIMIT')}</span>,
  },
]
// Closed at first, as before: the chart above already shows the largest
export function BorrowersTable({ rows }: { rows: BorrowerRow[] }) {
  return (
    <details className="mt-6 rounded-xl border border-line px-4 py-3">
      <summary className="cursor-pointer text-base font-medium text-accent-strong">
        {t('UI_RISK_ALL_BORROWERS', { count: String(rows.length) })}
      </summary>
      <div className="mt-4">
        <DataTable rows={rows} columns={BORROWER_COLUMNS} rowKey={row => row.partnerId} toolbar={null} viewKey="risk:borrowers" compact
          searchLabel={t('UI_SEARCH_PARTNERS')} emptyText={t('UI_NO_RECORDS_YET')} minWidth="56rem" />
      </div>
    </details>
  )
}

// ===== Location =====
export interface PlaceRow { key: number; province: string; city: string; borrowers: number; amount: string; amountValue: number; pct: number }
const PLACE_COLUMNS: Column<PlaceRow>[] = [
  { key: 'province', label: 'UI_RISK_PROVINCE', filter: 'select', text: row => row.province },
  { key: 'city', label: 'UI_RISK_CITY', text: row => row.city },
  { key: 'borrowers', label: 'UI_RISK_MC_BORROWERS', text: row => String(row.borrowers), compare: byNumber(row => row.borrowers), align: 'right' },
  { key: 'amount', label: 'UI_PRINCIPAL', text: row => row.amount, compare: byNumber(row => row.amountValue), align: 'right' },
  { key: 'pct', label: 'UI_RISK_COL_PCT_PORTFOLIO', text: row => pct(row.pct), compare: byNumber(row => row.pct), align: 'right' },
]
export function PlacesTable({ rows }: { rows: PlaceRow[] }) {
  return <DataTable rows={rows} columns={PLACE_COLUMNS} rowKey={row => row.key} toolbar={null} viewKey="risk:location" compact
    searchLabel={t('UI_RISK_SEARCH_PLACES')} emptyText={t('UI_NO_RECORDS_YET')} minWidth="40rem" />
}

// ===== Linked borrowers (by who recommended them) =====
export interface LinkRow { key: number; name: string; borrowers: number; amount: string; amountValue: number; pct: number }
const LINK_COLUMNS: Column<LinkRow>[] = [
  { key: 'name', label: 'UI_RISK_RECOMMENDER', text: row => row.name },
  { key: 'borrowers', label: 'UI_RISK_MC_BORROWERS', text: row => String(row.borrowers), compare: byNumber(row => row.borrowers), align: 'right' },
  { key: 'amount', label: 'UI_PRINCIPAL', text: row => row.amount, compare: byNumber(row => row.amountValue), align: 'right' },
  { key: 'pct', label: 'UI_RISK_COL_PCT_PORTFOLIO', text: row => pct(row.pct), compare: byNumber(row => row.pct), align: 'right' },
]
export function LinkedTable({ rows }: { rows: LinkRow[] }) {
  return <DataTable rows={rows} columns={LINK_COLUMNS} rowKey={row => row.key} toolbar={null} viewKey="risk:linked" compact
    searchLabel={t('UI_RISK_SEARCH_RECOMMENDERS')} emptyText={t('UI_NO_RECORDS_YET')} minWidth="36rem" />
}

// ===== Stress test (sort only: a few fixed rows) =====
export interface StressTableRow {
  key: number; scenario: string; lost: string; lostValue: number; equityAfter: string; equityAfterValue: number
  equityLostPct: number | null; debtToEquity: string; debtToEquityValue: number; picked?: boolean
}
const STRESS_COLUMNS: Column<StressTableRow>[] = [
  { key: 'scenario', label: 'UI_RISK_STRESS_SCENARIO', text: row => row.scenario, compare: byNumber(row => row.key),
    render: row => <span className={row.picked ? 'font-semibold' : ''}>{row.scenario}</span> },
  { key: 'lost', label: 'UI_RISK_STRESS_LOST', text: row => row.lost, compare: byNumber(row => row.lostValue), align: 'right' },
  { key: 'equityAfter', label: 'UI_RISK_STRESS_EQUITY_AFTER', text: row => row.equityAfter, compare: byNumber(row => row.equityAfterValue), align: 'right',
    render: row => <span className={row.equityAfterValue < 0 ? OVER : ''}>{row.equityAfter}</span> },
  { key: 'equityLost', label: 'UI_RISK_STRESS_EQUITY_LOST', text: row => (row.equityLostPct === null ? '—' : `${row.equityLostPct}%`),
    compare: byNumber(row => row.equityLostPct ?? -1), align: 'right',
    render: row => <span className={(row.equityLostPct ?? 0) >= 100 ? OVER : ''}>{row.equityLostPct === null ? '—' : `${row.equityLostPct}%`}</span> },
  { key: 'de', label: 'UI_RISK_STRESS_DE', text: row => row.debtToEquity, compare: byNumber(row => row.debtToEquityValue), align: 'right' },
]
export function StressTable({ rows }: { rows: StressTableRow[] }) {
  return <DataTable rows={rows} columns={STRESS_COLUMNS} rowKey={row => row.key} toolbar={null} viewKey="risk:stress" compact searchable={false}
    searchLabel="" emptyText={t('UI_NO_RECORDS_YET')} minWidth="44rem" />
}

// ===== Monte Carlo by grade (sort only) =====
export interface GradeRow { key: number; grade: string; borrowers: number; amount: string; amountValue: number; pdSet: number; pdUsed: number; period: number }
export function GradesTable({ rows, months }: { rows: GradeRow[]; months: number }) {
  const columns: Column<GradeRow>[] = [
    { key: 'grade', label: 'UI_RISK_MC_GRADE', text: row => row.grade, compare: byNumber(row => row.key) },
    { key: 'borrowers', label: 'UI_RISK_MC_BORROWERS', text: row => String(row.borrowers), compare: byNumber(row => row.borrowers), align: 'right' },
    { key: 'amount', label: 'UI_PRINCIPAL', text: row => row.amount, compare: byNumber(row => row.amountValue), align: 'right' },
    { key: 'pdSet', label: 'UI_RISK_MC_PD_SET', text: row => pct(row.pdSet), compare: byNumber(row => row.pdSet), align: 'right' },
    { key: 'pdUsed', label: 'UI_RISK_MC_PD_USED', text: row => pct(row.pdUsed), compare: byNumber(row => row.pdUsed), align: 'right' },
    { key: 'period', label: t('UI_RISK_MC_PERIOD', { months: String(months) }), text: row => pct(row.period), compare: byNumber(row => row.period), align: 'right' },
  ]
  return <DataTable rows={rows} columns={columns} rowKey={row => row.key} toolbar={null} viewKey="risk:mc-grades" compact searchable={false}
    searchLabel="" emptyText={t('UI_NO_RECORDS_YET')} minWidth="44rem" />
}

// ===== Monte Carlo by borrower =====
export interface McRow {
  partnerId: number; name: string; grade: string; creditScore: number | null; pd: number; pdWorking: string
  amount: string; amountValue: number; period: number; expected: string; expectedValue: number; expectedWorking: string
  failPct: number; contribution: string; contributionValue: number; share: number
}
export function McBorrowersTable({ rows, months }: { rows: McRow[]; months: number }) {
  const columns: Column<McRow>[] = [
    { key: 'name', label: 'UI_PARTNER', text: row => row.name },
    { key: 'grade', label: 'UI_RISK_MC_GRADE', filter: 'select', text: row => row.grade },
    { key: 'score', label: 'UI_CREDIT_SCORE', text: row => (row.creditScore === null ? '—' : String(row.creditScore)),
      compare: byNumber(row => row.creditScore ?? -1), align: 'right' },
    { key: 'pd', label: 'UI_RISK_MC_PD', text: row => pct(row.pd), compare: byNumber(row => row.pd), align: 'right',
      render: row => <>{pct(row.pd)}<span className="block text-xs text-muted">{row.pdWorking}</span></> },
    { key: 'amount', label: 'UI_PRINCIPAL', text: row => row.amount, compare: byNumber(row => row.amountValue), align: 'right' },
    { key: 'period', label: t('UI_RISK_MC_PERIOD', { months: String(months) }), text: row => pct(row.period), compare: byNumber(row => row.period), align: 'right' },
    { key: 'expected', label: 'UI_RISK_MC_EL_BORROWER', text: row => row.expected, compare: byNumber(row => row.expectedValue), align: 'right',
      render: row => <>{row.expected}<span className="block text-xs text-muted">{row.expectedWorking}</span></> },
    { key: 'failPct', label: 'UI_RISK_MC_TAIL_DEFAULTS', text: row => pct(row.failPct), compare: byNumber(row => row.failPct), align: 'right' },
    { key: 'contribution', label: 'UI_RISK_MC_CONTRIBUTION', text: row => row.contribution, compare: byNumber(row => row.contributionValue), align: 'right',
      render: row => <span className="font-medium text-ink">{row.contribution}</span> },
    { key: 'share', label: 'UI_SHARE', text: row => pct(row.share), compare: byNumber(row => row.share), align: 'right' },
  ]
  return <DataTable rows={rows} columns={columns} rowKey={row => row.partnerId} toolbar={null} viewKey="risk:mc-borrowers" compact
    defaultSort={{ key: 'contribution', direction: 'desc' }}
    searchLabel={t('UI_SEARCH_PARTNERS')} emptyText={t('UI_NO_RECORDS_YET')} minWidth="72rem" />
}

// ===== Collection rate per due month =====
export interface CollectionRow {
  key: number; month: string; monthSort: string; installments: number; due: string; dueValue: number
  onTime: string; onTimeValue: number; onTimePct: number; collected: string; collectedValue: number; collectedPct: number
}
const COLLECTION_COLUMNS: Column<CollectionRow>[] = [
  { key: 'month', label: 'UI_MONTH', text: row => row.month, compare: (a, b) => a.monthSort.localeCompare(b.monthSort) },
  { key: 'installments', label: 'UI_RISK_COL_INSTALLMENTS', text: row => String(row.installments), compare: byNumber(row => row.installments), align: 'right' },
  { key: 'due', label: 'UI_RISK_COL_DUE', text: row => row.due, compare: byNumber(row => row.dueValue), align: 'right' },
  { key: 'onTime', label: 'UI_RISK_COL_ON_TIME', text: row => row.onTime, compare: byNumber(row => row.onTimeValue), align: 'right' },
  { key: 'onTimePct', label: 'UI_RISK_COL_ON_TIME_PCT', text: row => pct(row.onTimePct), compare: byNumber(row => row.onTimePct), align: 'right',
    render: row => <span className="font-medium text-ink">{pct(row.onTimePct)}</span> },
  { key: 'collected', label: 'UI_RISK_COL_COLLECTED', text: row => row.collected, compare: byNumber(row => row.collectedValue), align: 'right' },
  { key: 'collectedPct', label: 'UI_RISK_COL_COLLECTED_PCT', text: row => pct(row.collectedPct), compare: byNumber(row => row.collectedPct), align: 'right' },
]
export function CollectionTable({ rows, viewKey }: { rows: CollectionRow[]; viewKey: string }) {
  return <DataTable rows={rows} columns={COLLECTION_COLUMNS} rowKey={row => row.key} toolbar={null} viewKey={viewKey} compact
    searchLabel={t('UI_RISK_SEARCH_MONTHS')} emptyText={t('UI_NO_RECORDS_YET')} minWidth="52rem" />
}

// ===== Liquidity ladder =====
export interface LadderRow { key: number; month: string; principal: string; principalValue: number; interest: string; interestValue: number; total: string; totalValue: number }
const LADDER_COLUMNS: Column<LadderRow>[] = [
  { key: 'month', label: 'UI_MONTH', text: row => row.month, compare: byNumber(row => row.key) },
  { key: 'principal', label: 'UI_PRINCIPAL', text: row => row.principal, compare: byNumber(row => row.principalValue), align: 'right' },
  { key: 'interest', label: 'UI_INTEREST', text: row => row.interest, compare: byNumber(row => row.interestValue), align: 'right' },
  { key: 'total', label: 'UI_TOTAL', text: row => row.total, compare: byNumber(row => row.totalValue), align: 'right',
    render: row => <span className="font-medium text-ink">{row.total}</span> },
]
export function LadderTable({ rows }: { rows: LadderRow[] }) {
  return <DataTable rows={rows} columns={LADDER_COLUMNS} rowKey={row => row.key} toolbar={null} viewKey="risk:ladder" compact
    searchLabel={t('UI_RISK_SEARCH_MONTHS')} emptyText={t('UI_NO_RECORDS_YET')} minWidth="36rem" />
}
