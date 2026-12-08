import Link from 'next/link'
import { t } from '../../../../lib/captions/t'

// A contract that was never there, or was removed (e.g. undone renewal)
export default function CbfContractNotFound() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">{t('UI_CBF_NOT_FOUND')}</h1>
      <p className="text-base text-body">{t('UI_CBF_NOT_FOUND_HINT')}</p>
      <Link href="/investors" className="text-base font-medium text-accent-strong hover:underline">{t('UI_INVESTORS')}</Link>
    </div>
  )
}
