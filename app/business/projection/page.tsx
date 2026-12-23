import Link from 'next/link'
import { redirect } from 'next/navigation'
import MonthPicker from '../../../components/business/MonthPicker'
import ReportTable, { ReportColumn } from '../../../components/business/ReportTable'
import { formatMonth, trimNumber } from '../../../components/business/display'
import PageHeader from '../../../components/PageHeader'
import { getProjectionInput } from '../../../lib/api/business'
import { getCurrentUser } from '../../../lib/api/session'
import { project } from '../../../lib/business/projection'
import { formatMoney, sumMoney, toAmount } from '../../../lib/format'
import { can } from '../../../lib/permissions'
import { t } from '../../../lib/captions/t'

const COLUMNS: ReportColumn[] = [
  { name: 'MonthStart', label: 'UI_MONTH', kind: 'month' },
  { name: 'Capital', label: 'UI_CAPITAL', kind: 'money' },
  { name: 'Portfolio', label: 'UI_PORTFOLIO', kind: 'money' },
  { name: 'UtilizationPct', label: 'UI_UTILIZATION', kind: 'percent' },
  { name: 'InterestIncome', label: 'UI_GROSS_PROFIT', kind: 'money' },
  { name: 'SecuredIncome', label: 'UI_PROJ_SECURED_INCOME', kind: 'money' },
  { name: 'IncomePct', label: 'UI_INCOME_PCT', kind: 'percent' },
  { name: 'OwnerSalary', label: 'UI_OWNER_SALARY', kind: 'money' },
  { name: 'AgentSalary', label: 'UI_AGENT_SALARY', kind: 'money' },
  { name: 'Overhead', label: 'UI_OVERHEAD', kind: 'money' },
  { name: 'OtherCost', label: 'UI_OTHER_COSTS', kind: 'money' },
  { name: 'BankInterest', label: 'UI_BANK_INTEREST', kind: 'money' },
  { name: 'InvestorInterest', label: 'UI_INVESTOR_INTEREST', kind: 'money' },
  { name: 'TotalCosts', label: 'UI_TOTAL_COSTS', kind: 'money' },
  { name: 'NetProfit', label: 'UI_NET_PROFIT', kind: 'money', strong: true },
  { name: 'BankPrincipal', label: 'UI_BANK_PRINCIPAL_PAID', kind: 'money' },
  { name: 'InvestorPrincipal', label: 'UI_INVESTOR_PRINCIPAL_REPAID', kind: 'money' },
  { name: 'NetCashFlow', label: 'UI_NET_CASH_FLOW', kind: 'money', strong: true },
  { name: 'CashQuota', label: 'UI_PROJ_QUOTA', kind: 'money', strong: true },
  { name: 'QuotaShort', label: 'UI_PROJ_QUOTA_SHORT', kind: 'money' },
  { name: 'ExtraLending', label: 'UI_PROJ_EXTRA_LENDING', kind: 'money' },
  { name: 'ReleaseTarget', label: 'UI_PROJ_RELEASE_TARGET', kind: 'money', strong: true },
  { name: 'QuotaStatus', label: 'UI_PROJ_QUOTA_STATUS', kind: 'text' },
  { name: 'Reserves', label: 'UI_ALL_FUNDS', kind: 'money' },
  { name: 'BankDebt', label: 'UI_BANK_DEBT_LEFT', kind: 'money' },
  { name: 'InvestorDebt', label: 'UI_INVESTOR_DEBT', kind: 'money' },
]

// Shown only when actual months are: which rows are actual, this month so far, or projected
const KIND: ReportColumn = { name: 'RowKind', label: 'UI_PROJ_ROW_KIND', kind: 'text' }

// Projected months, after the actual months from ?from=YYYY-MM (none = projected months only)
export default async function ProjectionPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) redirect('/dashboard')

  const { from } = await searchParams
  const input = await getProjectionInput()
  const result = project(input)
  const a = result?.assumptions
  const assumptions: [string, string][] = a ? [
    ['UI_PROJ_START', formatMonth(a.startMonth)],
    ['UI_PROJ_MONTHS', String(a.monthsAhead)],
    ['UI_PROJ_UTILIZATION', `${trimNumber(a.utilizationPct)}%`],
    ['UI_PROJ_INTEREST', `${trimNumber(a.interestPct)}% ${t(a.interestSource === 'setting' ? 'UI_PROJ_FROM_SETTING' : a.interestSource === 'loans' ? 'UI_PROJ_FROM_LOANS' : 'UI_PROJ_FROM_HISTORY')}`],
    ['UI_PROJ_COMMISSION', `${trimNumber(a.commissionPct)}%`],
    ['UI_PROJ_AGENT_FIXED', formatMoney(a.agentFixed)],
    ['UI_OWNER_SALARY', formatMoney(a.ownerSalary)],
    ['UI_OVERHEAD', formatMoney(a.overhead)],
    ['UI_OTHER_COSTS', formatMoney(a.other)],
    ['UI_PROJ_EMERGENCY', formatMoney(a.emergencyMonthly)],
    ['UI_PROJ_TARGET_CASHFLOW', formatMoney(a.targetCashFlow)],
    ['UI_PROJ_BANK_LOANS', String(a.openBankLoans)],
    ['UI_PROJ_INVESTOR_CONTRACTS', String(a.openContracts)],
    // Only while the base month is still in progress
    ...(input.baseInProgress ? [
      ['UI_PROJ_UNPAID_BILLS', formatMoney(a.unpaidBills)],
      ['UI_PROJ_INTEREST_TO_COLLECT', formatMoney(a.interestToCollect)],
      ['UI_PROJ_RELEND_THIS_MONTH', formatMoney(a.relendThisMonth)],
    ] as [string, string][] : []),
  ] : []
  // Actual months come newest first; the newest is this month, still in progress
  const actualMonths = input.months.map(row => (row.MonthStart ?? '').slice(0, 7)).filter(Boolean)
  const shownFrom = from && actualMonths.includes(from) ? from : ''
  // This month: interest still to collect on loans already out (the schedule leaves out what was paid),
  // and with what came in so far, the month's gross profit from loans already out
  const stillDue = (month: string) => input.schedule.find(row => (row.MonthStart ?? '').slice(0, 7) === month.slice(0, 7))?.InterestDue || '0'
  const actual = shownFrom
    ? input.months.filter(row => (row.MonthStart ?? '').slice(0, 7) >= shownFrom).reverse()
      .map((row, index, list) => {
        if (index < list.length - 1) return { ...row, RowKind: t('UI_PROJ_ROW_ACTUAL') }
        const due = stillDue(row.MonthStart ?? '')
        return {
          ...row,
          RowKind: t('UI_PROJ_ROW_SO_FAR', { amount: formatMoney(due) }),
          SecuredIncome: toAmount(sumMoney([row.InterestIncome || '0', due])),
        }
      })
    : []
  const projected = (result?.rows ?? []).map(row => ({
    ...row, RowKind: t('UI_PROJ_ROW_PROJECTED'), QuotaStatus: t(`UI_PROJ_QUOTA_IS_${row.QuotaStatus}`),
  }))
  const rows = [...actual, ...projected]
  const columns = shownFrom ? [COLUMNS[0], KIND, ...COLUMNS.slice(1)] : COLUMNS

  return (
    <>
      <Link href="/business" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline">
        {t('UI_BUSINESS')}
      </Link>
      <PageHeader title={t('UI_PROJECTION')} description={t('UI_PROJECTION_DESCRIPTION')} />

      {a && (
        <section className="mb-8 rounded-2xl border border-line bg-surface p-6">
          <h2 className="mb-4 text-lg font-semibold text-ink">{t('UI_PROJ_ASSUMPTIONS')}</h2>
          <dl className="grid gap-x-8 gap-y-3 text-base sm:grid-cols-2 xl:grid-cols-3">
            {assumptions.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-body">{t(label)}</dt>
                <dd className="text-right font-medium tabular-nums text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-muted">{t('UI_PROJ_NOTE_3')}</p>
          <p className="mt-2 text-sm text-muted">{t('UI_PROJ_QUOTA_NOTE')}</p>
          <Link href="/business/setting" className="mt-3 inline-block text-base font-medium text-accent-strong hover:underline">
            {t('UI_PROJ_CHANGE_SETTINGS')}
          </Link>
        </section>
      )}

      <div className="mb-5">
        <MonthPicker months={input.months.map(row => row.MonthStart ?? '')} value={shownFrom}
          label="UI_PROJ_SHOW_FROM" param="from" noneLabel="UI_PROJ_SHOW_NONE" />
      </div>
      <ReportTable columns={columns} rows={rows} keyOf={row => row.MonthStart ?? ''} />
    </>
  )
}
