import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import ContractPicker from '../../../../components/business/ContractPicker'
import { displayValue } from '../../../../components/business/display'
import PrintButton from '../../../../components/PrintButton'
import { getInvestorStatement, type StatementContract } from '../../../../lib/api/business'
import { getCurrentUser } from '../../../../lib/api/session'
import { formatDate, formatMoney, manilaToday, sumMoney } from '../../../../lib/format'
import { can } from '../../../../lib/permissions'
import { t } from '../../../../lib/captions/t'

const TH = 'px-3 py-2 font-medium print:px-1.5 print:py-1'
const TD = 'px-3 py-2 tabular-nums text-body print:px-1.5 print:py-1'
const BOX = 'rounded-xl border border-line p-4'

// Printable statement for one investor, as of today. Backing shows as totals only (no loan numbers, no borrower names).
export default async function InvestorStatementPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ contract?: string }>
}) {
  const { id } = await params
  const { contract } = await searchParams
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) redirect('/dashboard')
  const found = await getInvestorStatement(id)
  if (!found) notFound()

  const { investor } = found
  // ?contract=<id> shows (and prints) one contract only; an unknown id falls back to all
  const chosen = found.contracts.find(c => String(c.id) === contract)
  const contracts = chosen ? [chosen] : found.contracts
  const today = manilaToday()
  const open = contracts.filter(c => c.status !== 'PAID')
  const placed = sumMoney(open.map(c => c.amount))
  const earned = sumMoney(open.map(c => c.interestEarned || '0'))
  const due = sumMoney(open.map(c => c.dueAtMaturity || '0'))
  // Payouts made plus every monthly interest credit (open and paid contracts)
  const paidOut = sumMoney(contracts.filter(c => c.status === 'PAID').map(c => c.payoutAmount || '0'))
    + sumMoney(contracts.map(c => c.interestCredited || '0'))
  const next = open.map(c => c.maturityDate).sort()[0]
  const label = (c: StatementContract) => c.contractNo || formatDate(c.startDate)
  const summary: [string, string, string][] = [
    ['UI_IS_PLACED', formatMoney(placed), 'UI_IS_PLACED_HINT'],
    ['UI_IS_EARNED', formatMoney(earned), 'UI_IS_EARNED_HINT'],
    ['UI_IS_DUE', formatMoney(due), 'UI_IS_DUE_HINT'],
    ['UI_IS_PAID_OUT', formatMoney(paidOut), 'UI_IS_PAID_OUT_HINT'],
  ]

  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-4 print:hidden">
        <Link href="/investors/investor" className="text-base font-medium text-accent-strong hover:underline">{t('UI_INVESTORS')}</Link>
        <PrintButton />
      </div>

      {found.contracts.length > 1 && (
        <div className="mb-4 print:hidden">
          <ContractPicker
            value={chosen ? String(chosen.id) : ''}
            contracts={found.contracts.map(c => ({
              value: String(c.id),
              label: `${label(c)} · ${t('UI_IS_TERM_VALUE', { start: formatDate(c.startDate), end: formatDate(c.maturityDate) })} · ${displayValue('cbfStatus', c.status)}`,
            }))}
          />
        </div>
      )}

      <article className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-8 print:gap-4 print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-muted">{t('UI_APP_NAME')}</p>
            <h1 className="text-2xl font-semibold text-ink">{t('UI_INVESTOR_STATEMENT')}</h1>
            <p className="text-base text-body">{t('UI_IS_AS_OF', { date: formatDate(today) })}</p>
          </div>
          <div className="text-right text-base">
            <p className="font-semibold text-ink">{investor.name}</p>
            {investor.contactNo && <p className="text-body">{investor.contactNo}</p>}
            {investor.email && <p className="text-body">{investor.email}</p>}
          </div>
        </header>

        {contracts.length === 0 ? <p className="text-muted">{t('UI_IS_NO_CONTRACTS')}</p> : (
          <>
            <section className="grid gap-3 sm:grid-cols-2 print:grid-cols-4">
              {summary.map(([name, value, hint]) => (
                <div key={name} className={BOX}>
                  <p className="text-sm text-muted">{t(name)}</p>
                  <p className="text-xl font-semibold tabular-nums text-ink">{value}</p>
                  <p className="mt-1 text-xs text-muted">{t(hint)}</p>
                </div>
              ))}
            </section>
            {next && <p className="text-base text-body">{t('UI_IS_NEXT_MATURITY', { date: formatDate(next) })}</p>}

            <section>
              <h2 className="mb-2 text-lg font-semibold text-ink">{t('UI_IS_CONTRACTS')}</h2>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-sm print:text-xs">
                  <thead><tr className="text-muted">
                    <th className={TH}>{t('UI_CBF_CONTRACT')}</th>
                    <th className={TH}>{t('UI_IS_TERM')}</th>
                    <th className={`${TH} text-right`}>{t('UI_AMOUNT')}</th>
                    <th className={`${TH} text-right`}>{t('UI_MONTHLY_RATE')}</th>
                    <th className={`${TH} text-right`}>{t('UI_IS_MONTHS_HELD')}</th>
                    <th className={`${TH} text-right`}>{t('UI_IS_INTEREST_EARNED')}</th>
                    <th className={`${TH} text-right`}>{t('UI_INTEREST_CREDITED')}</th>
                    <th className={`${TH} text-right`}>{t('UI_INVESTOR_LOSS_SHARE')}</th>
                    <th className={`${TH} text-right`}>{t('UI_DUE_AT_MATURITY')}</th>
                    <th className={TH}>{t('UI_STATUS')}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-line">
                    {contracts.map(c => (
                      <tr key={c.id}>
                        <td className="px-3 py-2 text-ink">{label(c)}</td>
                        <td className={TD}>{t('UI_IS_TERM_VALUE', { start: formatDate(c.startDate), end: formatDate(c.maturityDate) })}</td>
                        <td className={`${TD} text-right font-medium text-ink`}>{formatMoney(c.amount)}</td>
                        <td className={`${TD} text-right`}>{displayValue('percent', c.monthlyRate)}</td>
                        <td className={`${TD} text-right`}>{t('UI_IS_MONTHS_OF', { held: c.monthsHeld || '0', lockIn: c.lockInMonths })}</td>
                        <td className={`${TD} text-right`}>{formatMoney(c.interestEarned || '0')}</td>
                        <td className={`${TD} text-right`}>{formatMoney(c.interestCredited || '0')}</td>
                        <td className={`${TD} text-right`}>{formatMoney(c.lossShare || '0')}</td>
                        <td className={`${TD} text-right font-medium text-ink`}>{c.status === 'PAID' ? '—' : formatMoney(c.dueAtMaturity || '0')}</td>
                        <td className={TD}>
                          {displayValue('cbfStatus', c.status)}
                          {c.status === 'PAID' && <span className="block text-xs">{t('UI_IS_PAID_ON', { amount: formatMoney(c.payoutAmount), date: formatDate(c.payoutDate) })}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {open.length > 0 && (
              <section className="break-inside-avoid">
                <h2 className="mb-2 text-lg font-semibold text-ink">{t('UI_IS_BACKING')}</h2>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-body">
                  {open.map(c => {
                    const backed = Number(c.backing.backed) || 0
                    const rest = Math.max(0, Number(c.amount) - backed)
                    // No loans yet: the general loan portfolio stands behind it. Part loans: say what covers the rest.
                    const key = c.backing.loans === 0 || backed <= 0 ? 'UI_IS_BACKING_GENERAL'
                      : rest > 0.004 ? 'UI_IS_BACKING_PART' : 'UI_IS_BACKING_LINE'
                    return (
                      <li key={c.id}>
                        {t(key, {
                          contract: label(c), backed: formatMoney(String(backed)), amount: formatMoney(c.amount),
                          loans: c.backing.loans, rest: formatMoney(rest.toFixed(2)),
                        })}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <section className="break-inside-avoid">
              <h2 className="mb-2 text-lg font-semibold text-ink">{t('UI_IS_TERMS')}</h2>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-body">
                {open.map(c => (
                  <li key={c.id}>
                    {t(c.investorBearsLoss ? 'UI_IS_TERM_LOSS_INVESTOR' : 'UI_IS_TERM_LOSS_OWNER', { contract: label(c) })}{' '}
                    {t(c.earlyInterest ? 'UI_IS_TERM_EARLY_YES' : 'UI_IS_TERM_EARLY_NO')}
                  </li>
                ))}
                <li>{t('UI_IS_TERM_REPLACE')}</li>
              </ul>
            </section>
          </>
        )}

        <p className="border-t border-line pt-4 text-sm text-muted">{t('UI_IS_DISCLAIMER')}</p>
        <footer className="grid grid-cols-2 gap-10 pt-8 text-sm text-body">
          <p className="border-t border-ink pt-2">{t('UI_IS_PREPARED_BY')}</p>
          <p className="border-t border-ink pt-2">{t('UI_IS_RECEIVED_BY')}</p>
        </footer>
      </article>
    </>
  )
}
