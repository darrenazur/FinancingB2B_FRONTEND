import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import ConfirmAction from '../../../../components/actions/ConfirmAction'
import CbfContractLoans from '../../../../components/business/CbfContractLoans'
import CbfRenewButton from '../../../../components/business/CbfRenewButton'
import { displayValue } from '../../../../components/business/display'
import PageHeader from '../../../../components/PageHeader'
import { undoCbfRenew } from '../../../business/actions'
import { getBizOptions, getBizSettings, getCbfContract } from '../../../../lib/api/business'
import { getCurrentUser } from '../../../../lib/api/session'
import { can } from '../../../../lib/permissions'
import { t } from '../../../../lib/captions/t'

const SECONDARY_BUTTON = 'rounded-xl border border-[var(--border)] bg-surface px-6 py-3 text-base font-medium text-ink hover:bg-elevated'
const BANNER = 'rounded-xl border border-line bg-elevated px-4 py-3 text-base text-body'

// One CBF contract with everything that backs it: maturity, payout due, and each loan's grade and last due date
export default async function CbfContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) redirect('/dashboard')

  const [found, options, settings] = await Promise.all([getCbfContract(id), getBizOptions(['cbfLoan']), getBizSettings()])
  if (!found) notFound()
  const { contract, loans, renewedInto, renewedFrom } = found
  const canManage = can(permissions, 'business.manage')
  const money = (value: string) => displayValue('money', value || '0')

  const amount = Number(contract.Amount) || 0
  const backedPct = amount > 0 ? Math.min(100, (Number(contract.Backed) || 0) / amount * 100) : 0
  const facts: [string, string][] = [
    ['UI_AMOUNT_INVESTED', displayValue('money', contract.Amount)],
    ['UI_MONTHLY_RATE', displayValue('percent', contract.MonthlyRate)],
    ['UI_START_DATE', displayValue('date', contract.StartDate)],
    ['UI_MATURITY_DATE', displayValue('date', contract.MaturityDate)],
    ['UI_DUE_AT_MATURITY', displayValue('money', contract.DueAtMaturity)],
    ['UI_STATUS', displayValue('cbfStatus', contract.Status)],
  ]

  return (
    <>
      <Link href="/investors/cbf" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline">
        {t('UI_CBF_CONTRACTS')}
      </Link>
      <PageHeader
        title={[contract.ContractNo, contract.InvestorName].filter(Boolean).join(' · ')}
        description={t('UI_CBF_CONTRACTS_DESCRIPTION')}
      />

      {(renewedFrom || renewedInto || (canManage && contract.Status === 'MATURED')) && (
        <div className="mb-6 flex flex-col gap-3">
          {renewedFrom && (
            <div className={`${BANNER} flex flex-wrap items-center justify-between gap-3`}>
              <p>
                {t('UI_CBF_RENEWED_FROM', {
                  contractNo: renewedFrom.oldNo, date: displayValue('date', renewedFrom.date), reinvested: money(renewedFrom.reinvested),
                  mode: t(renewedFrom.mode === 'ALL' ? 'UI_CBF_RENEW_MODE_ALL' : 'UI_CBF_RENEW_MODE_PRINCIPAL'),
                })}
                {' '}<Link href={`/investors/contract/${renewedFrom.oldId}`} className="font-medium text-accent-strong hover:underline">{renewedFrom.oldNo}</Link>
              </p>
              {canManage && renewedFrom.canUndo && (
                <ConfirmAction
                  label={t('UI_CBF_RENEW_UNDO')}
                  title={t('UI_CBF_RENEW_UNDO')}
                  message={t('UI_CBF_RENEW_UNDO_CONFIRM', { contractNo: renewedFrom.oldNo })}
                  action={undoCbfRenew.bind(null, id, renewedFrom.oldId)}
                  reasonLabel={t('UI_REASON')}
                  triggerClass={SECONDARY_BUTTON}
                />
              )}
            </div>
          )}
          {renewedInto && (
            <p className={BANNER}>
              {t('UI_CBF_RENEWED_INTO', {
                contractNo: renewedInto.newNo, date: displayValue('date', renewedInto.date),
                reinvested: money(renewedInto.reinvested), cash: money(renewedInto.paidInCash),
              })}
              {' '}<Link href={`/investors/contract/${renewedInto.newId}`} className="font-medium text-accent-strong hover:underline">{renewedInto.newNo}</Link>
            </p>
          )}
          {canManage && contract.Status === 'MATURED' && (
            <div>
              <CbfRenewButton
                contractId={id}
                contractNo={contract.ContractNo}
                amount={contract.Amount}
                lossShare={contract.LossShare}
                interestAtMaturity={contract.InterestAtMaturity}
                interestCredited={contract.InterestCredited}
                dueAtMaturity={contract.DueAtMaturity}
                maturityDate={contract.MaturityDate}
                settingRate={settings.CBF_RATE_PCT ?? ''}
                settingLockIn={settings.CBF_LOCKIN_MONTHS ?? ''}
                className={SECONDARY_BUTTON}
              />
            </div>
          )}
        </div>
      )}

      <section className="mb-10 flex flex-col gap-6 rounded-2xl border border-line bg-surface p-6">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-muted">{t(label)}</dt>
              <dd className="text-lg font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col gap-2">
          <div className="h-3 overflow-hidden rounded-full bg-page" role="progressbar" aria-valuenow={Math.round(backedPct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${backedPct}%` }} />
          </div>
          <p className="text-base text-body">
            {t('UI_BACKED_OF_AMOUNT', { backed: displayValue('money', contract.Backed || '0'), amount: displayValue('money', contract.Amount) })}
            {' · '}{t('UI_NOT_BACKED_YET')}{': '}<span className="font-semibold text-ink">{displayValue('money', contract.Unbacked || '0')}</span>
          </p>
        </div>
      </section>

      <CbfContractLoans
        contractId={id}
        maturityDate={contract.MaturityDate}
        loans={loans}
        options={options}
        canEdit={canManage}
      />
    </>
  )
}
