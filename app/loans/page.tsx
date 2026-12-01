import { redirect } from 'next/navigation'
import LoansTable from '../../components/loans/LoansTable'
import PageHeader from '../../components/PageHeader'
import { getBizSettings, getDashboard, getRiskLoans } from '../../lib/api/business'
import { getAssignableUsers, getLoanLookups, getLoans, getPartners } from '../../lib/api/financing'
import { getCurrentUser } from '../../lib/api/session'
import { exposures, type ExposureCheck } from '../../lib/business/risk'
import { toAmount } from '../../lib/format'
import { can } from '../../lib/permissions'
import { t } from '../../lib/captions/t'

export default async function LoansPage() {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'loan.view')) redirect('/dashboard')

  const [loans, partners, lookups, users, exposure] = await Promise.all([
    getLoans(),
    can(permissions, 'partner.view') ? getPartners() : [],
    getLoanLookups(),
    can(permissions, 'partner.assign') ? getAssignableUsers() : [],
    can(permissions, 'business.view') ? getExposureCheck() : null,
  ])
  const verifiedPartners = partners
    .filter(partner => partner.status === 'VERIFIED' && !partner.deleted)
    .map(partner => ({ id: partner.id, label: partner.name }))

  return (
    <>
      <PageHeader title={t('UI_LOANS')} description={t('UI_ON_RECORD', { count: loans.length })} />
      <LoansTable loans={loans} verifiedPartners={verifiedPartners} lookups={lookups} users={users} permissions={permissions} exposure={exposure} />
    </>
  )
}

// Each borrower's principal still out, the portfolio, equity and the limits, for the warning on Add loan
async function getExposureCheck(): Promise<ExposureCheck> {
  const [loans, dashboard, settings] = await Promise.all([getRiskLoans(), getDashboard(), getBizSettings()])
  const items = exposures(loans)
  return {
    byPartner: Object.fromEntries(items.map(item => [item.partnerId, toAmount(item.principal)])),
    portfolio: toAmount(items.reduce((sum, item) => sum + item.principal, BigInt(0))),
    equity: dashboard?.Equity || '0',
    maxPortfolioPct: Number(settings.RISK_MAX_BORROWER_PORTFOLIO_PCT) || 0,
    maxEquityPct: Number(settings.RISK_MAX_BORROWER_EQUITY_PCT) || 0,
  }
}
