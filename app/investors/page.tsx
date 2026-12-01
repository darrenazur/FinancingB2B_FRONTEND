import Link from 'next/link'
import { redirect } from 'next/navigation'
import PageHeader from '../../components/PageHeader'
import { getCurrentUser } from '../../lib/api/session'
import { BIZ_RESOURCES } from '../../lib/business/resources'
import { can } from '../../lib/permissions'
import { t } from '../../lib/captions/t'

// Investors: CBF investors, contracts, backing loans and payouts. Same records and API as before (Business);
// the money still counts in the business cash, statements, report and projection.
export default async function InvestorsPage() {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) redirect('/dashboard')

  return (
    <>
      <PageHeader title={t('UI_INVESTORS')} description={t('UI_INVESTORS_HUB_DESCRIPTION')} />
      <p className="mb-6 rounded-xl border border-line bg-elevated px-5 py-3 text-base text-body">{t('UI_INVESTORS_HUB_NOTE')}</p>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {BIZ_RESOURCES.filter(resource => resource.menu === 'investors').map(resource => (
          <Link key={resource.key} href={`/investors/${resource.key}`}
            className="rounded-2xl border border-line bg-surface p-7 transition-colors hover:border-accent">
            <p className="text-lg font-semibold text-ink">{t(resource.label)}</p>
            <p className="mt-2 text-base text-body">{t(resource.description)}</p>
          </Link>
        ))}
      </div>
    </>
  )
}
