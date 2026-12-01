import Link from 'next/link'
import { redirect } from 'next/navigation'
import PageHeader from '../../../components/PageHeader'
import HealthView from '../../../components/security/HealthView'
import { getSystemHealth } from '../../../lib/api/health'
import { getCurrentUser } from '../../../lib/api/session'
import { can } from '../../../lib/permissions'
import { t } from '../../../lib/captions/t'

export default async function HealthPage() {
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'system.health')) redirect('/dashboard')

  return (
    <>
      <Link href="/config" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline">
        {t('UI_CONFIGURATION')}
      </Link>
      <PageHeader title={t('UI_SYSTEM_HEALTH')} description={t('UI_SYSTEM_HEALTH_INTRO_LIVE')} />
      <HealthView health={await getSystemHealth()} />
    </>
  )
}
