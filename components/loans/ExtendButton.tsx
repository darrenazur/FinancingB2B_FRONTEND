'use client'

import { useState } from 'react'
import { extendLoan } from '../../app/loans/actions'
import type { Installment } from '../../lib/api/financing'
import { formatDate, formatMoney, sumMoney } from '../../lib/format'
import FormDialog, { decimalOnly, Field, INPUT, useFields } from '../forms/FormDialog'
import { t } from '../../lib/captions/t'

const ZERO = BigInt(0)
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1)
const RATE = /^\d{1,3}(\.\d{1,2})?$/

interface ExtendButtonProps {
  loanId: number
  loanNo: string
  currency: string
  installments: Installment[]
  // The loan's original principal: the saved principal less a processing fee added to the loan
  basePrincipal: string
  monthlyRate: number
  className: string
}

export default function ExtendButton(props: ExtendButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button onClick={() => setOpen(true)} className={props.className}>{t('UI_EXTEND_LOAN')}</button>
      {open && <ExtendForm {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

// The same numbers as LOANEXTEND_SP: interest is paid before principal on each installment, so the principal left
// is what was paid beyond the interest. The SP checks everything again when saving.
function ExtendForm({ loanId, loanNo, currency, installments, basePrincipal, monthlyRate, onClose }: ExtendButtonProps & { onClose: () => void }) {
  const money = (value: string | bigint) => formatMoney(value, currency)
  const live = installments.filter(item => item.status !== 'CANCELLED')
  const moved = live.reduce((total, item) => {
    const paid = sumMoney([item.paid])
    const interest = sumMoney([item.interest])
    const left = sumMoney([item.principal]) - (paid > interest ? paid - interest : ZERO)
    return left > ZERO ? total + left : total
  }, ZERO)
  const lastDue = live.map(item => item.dueDate.slice(0, 10)).sort().at(-1) ?? ''

  const { values, field } = useFields({ Months: '1', InterestRate: String(Number(monthlyRate.toFixed(2))), Reason: '' })

  const months = Number(values.Months)
  const rateOk = RATE.test(values.InterestRate) && Number(values.InterestRate) <= 100
  // base x rate% x months, rounded to centavos (money is scaled by 100,000)
  const added = rateOk ? toCents(sumMoney([basePrincipal]) * sumMoney([values.InterestRate]) * BigInt(months) / BigInt(10000000)) : null
  const each = (total: bigint) => toCents(total / BigInt(months))

  const rows: [string, string, string?][] = [
    [t('UI_EXTEND_PRINCIPAL_MOVED'), money(moved)],
    [t('UI_EXTEND_INTEREST_ADDED'), added === null ? '—' : money(added),
      t('UI_EXTEND_INTEREST_WORKING', { principal: money(basePrincipal), rate: `${values.InterestRate || 0}%`, months })],
    ...(added !== null ? [[t('UI_EXTEND_EACH'), money(each(moved) + each(added)),
      t('UI_EXTEND_EACH_WORKING', { principal: money(each(moved)), interest: money(each(added)) })] as [string, string, string?]] : []),
    ...(lastDue ? [[t('UI_EXTEND_NEW_MATURITY'), formatDate(addMonths(lastDue, months))] as [string, string]] : []),
  ]

  return (
    <FormDialog title={t('UI_EXTEND_LOAN_TITLE', { loanNo })} action={extendLoan.bind(null, loanId)} onClose={onClose} lock={{ type: 'LOAN', id: loanId }} wide>
      <p className="text-base text-muted">{t('UI_EXTEND_INTRO')}</p>
      <Field label={t('UI_EXTEND_MONTHS')}>
        <select {...field('Months')} required className={INPUT}>
          {MONTHS.map(count => <option key={count} value={count}>{t('UI_EXTEND_MONTHS_VALUE', { months: count })}</option>)}
        </select>
      </Field>
      <Field label={t('UI_EXTEND_RATE')} hint={t('UI_EXTEND_RATE_HINT', { principal: money(basePrincipal), rate: `${Number(monthlyRate.toFixed(2))}%` })}>
        <input
          {...field('InterestRate', decimalOnly(2))}
          required
          inputMode="decimal"
          pattern="\d{1,3}(\.\d{1,2})?"
          className={INPUT}
        />
      </Field>
      <dl className="grid gap-x-6 gap-y-3 rounded-2xl border border-line bg-elevated p-5 sm:grid-cols-[1fr_max-content]">
        {rows.map(([label, value, working]) => (
          <div key={label} className="contents">
            <dt className="text-base text-body">
              {label}
              {working && <span className="block text-sm text-muted">{working}</span>}
            </dt>
            <dd className="text-right text-base font-medium tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <Field label={t('UI_REASON')}>
        <textarea {...field('Reason')} required rows={3} maxLength={500} className={INPUT} />
      </Field>
    </FormDialog>
  )
}

// Rounds a scaled amount to centavos, half up (amounts here are never negative)
function toCents(scaled: bigint): bigint {
  return ((scaled + BigInt(500)) / BigInt(1000)) * BigInt(1000)
}

// The same as SQL DATEADD(MONTH): the day stays, or becomes the month's last day if that month is shorter
function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const total = month - 1 + months
  const y = year + Math.floor(total / 12)
  const m = total % 12
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}
