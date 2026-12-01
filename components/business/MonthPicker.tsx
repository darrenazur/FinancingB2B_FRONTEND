'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { INPUT } from '../forms/FormDialog'
import { formatMonth } from './display'
import { t } from '../../lib/captions/t'

// Chooses the month to show. The month goes in the address as ?<param>=YYYY-MM (default ?month=).
// noneLabel adds a first choice with no month, which drops the parameter.
export default function MonthPicker({ months, value, label = 'UI_MONTH', param = 'month', noneLabel }: {
  months: string[]; value: string; label?: string; param?: string; noneLabel?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  return (
    <label className="flex items-center gap-3 text-base text-body">
      {t(label)}
      <select
        value={value}
        disabled={pending}
        // scroll: false keeps the page where it is; only the data under the picker changes
        onChange={event => startTransition(() => router.push(event.target.value ? `${pathname}?${param}=${event.target.value}` : pathname, { scroll: false }))}
        className={`${INPUT} w-auto`}
      >
        {noneLabel && <option value="">{t(noneLabel)}</option>}
        {months.map(month => <option key={month} value={month.slice(0, 7)}>{formatMonth(month)}</option>)}
      </select>
    </label>
  )
}
