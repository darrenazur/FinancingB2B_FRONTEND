'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { INPUT } from '../forms/FormDialog'
import { t } from '../../lib/captions/t'

// Chooses one contract to show (and print). The contract goes in the address as ?contract=<id>; "All contracts" drops it.
export default function ContractPicker({ contracts, value }: { contracts: { value: string; label: string }[]; value: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  return (
    <label className="flex items-center gap-3 text-base text-body">
      {t('UI_IS_SHOW')}
      <select
        value={value}
        disabled={pending}
        onChange={event => startTransition(() => router.push(event.target.value ? `${pathname}?contract=${event.target.value}` : pathname, { scroll: false }))}
        className={`${INPUT} w-auto`}
      >
        <option value="">{t('UI_IS_ALL_CONTRACTS')}</option>
        {contracts.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
      </select>
    </label>
  )
}
