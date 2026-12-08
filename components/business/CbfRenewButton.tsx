'use client'

import { useState } from 'react'
import { renewCbf } from '../../app/business/actions'
import { formatDate, formatMoney, manilaToday, sumMoney } from '../../lib/format'
import FormDialog, { decimalOnly, digitsOnly, Field, INPUT, useFields } from '../forms/FormDialog'
import { t } from '../../lib/captions/t'

const ZERO = BigInt(0)
const RATE = /^\d{1,3}(\.\d{1,2})?$/

interface CbfRenewButtonProps {
  contractId: string
  contractNo: string
  // From BIZCBF_VW, as exact text
  amount: string
  lossShare: string
  interestAtMaturity: string
  interestCredited: string
  dueAtMaturity: string
  maturityDate: string
  // Business Settings CBF_RATE_PCT and CBF_LOCKIN_MONTHS, the form's defaults
  settingRate: string
  settingLockIn: string
  className: string
}

export default function CbfRenewButton(props: CbfRenewButtonProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} className={props.className}>{t('UI_CBF_RENEW')}</button>
      {open && <RenewForm {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

// The same numbers as BIZCBF_RENEW_SP; the SP works them out again when saving
function RenewForm({ contractId, contractNo, amount, lossShare, interestAtMaturity, interestCredited, dueAtMaturity, maturityDate,
  settingRate, settingLockIn, onClose }: CbfRenewButtonProps & { onClose: () => void }) {
  const { values, setValues, field } = useFields({
    RenewDate: manilaToday(), RenewMode: 'ALL', MonthlyRate: settingRate, LockInMonths: settingLockIn, MoveLoans: '1', Remarks: '',
  })
  const due = sumMoney([dueAtMaturity || '0'])
  const principal = sumMoney([amount]) - sumMoney([lossShare || '0'])
  const reinvest = values.RenewMode === 'ALL' ? due : principal < due ? principal : due
  const cash = due - reinvest
  // Blank rate or lock-in = the setting, as in the SP
  const rate = values.MonthlyRate || settingRate
  const months = Number(values.LockInMonths || settingLockIn) || 0
  const rateOk = RATE.test(rate) && Number(rate) <= 100
  // amount x rate% rounded to centavos, x months (money is scaled by 100,000), like BIZCBF_VW
  const monthly = rateOk ? toCents(reinvest * sumMoney([rate]) / BigInt(10000000)) : null

  const rows: [string, string, string?][] = [
    [t('UI_CBF_RENEW_PAYOUT'), formatMoney(due), t('UI_CBF_RENEW_PAYOUT_WORKING', {
      amount: formatMoney(amount), loss: formatMoney(lossShare || '0'), interest: formatMoney(interestAtMaturity || '0'), credited: formatMoney(interestCredited || '0'),
    })],
    [t('UI_CBF_RENEW_NEW_AMOUNT'), formatMoney(reinvest)],
    [t('UI_CBF_RENEW_CASH'), formatMoney(cash > ZERO ? cash : ZERO)],
    ...(monthly !== null && months > 0 ? [[t('UI_CBF_RENEW_NEW_INTEREST'), formatMoney(monthly * BigInt(months)),
      t('UI_CBF_RENEW_NEW_INTEREST_WORKING', { amount: formatMoney(reinvest), rate: `${rate}%`, months })] as [string, string, string]] : []),
    ...(months > 0 && /^\d{4}-\d{2}-\d{2}$/.test(values.RenewDate)
      ? [[t('UI_CBF_RENEW_NEW_MATURITY'), formatDate(addMonths(values.RenewDate, months))] as [string, string]] : []),
  ]

  return (
    <FormDialog title={t('UI_CBF_RENEW_TITLE', { contractNo })} action={renewCbf.bind(null, contractId)} onClose={onClose} wide>
      <p className="text-base text-muted">{t('UI_CBF_RENEW_INTRO')}</p>
      <Field label={t('UI_CBF_RENEW_DATE')}>
        <input type="date" {...field('RenewDate')} required min={maturityDate.slice(0, 10)} max={manilaToday()} className={INPUT} />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-ink">{t('UI_CBF_RENEW_MODE')}</legend>
        {(['ALL', 'PRINCIPAL'] as const).map(mode => (
          <label key={mode} className="flex items-center gap-2 text-base text-body">
            <input type="radio" name="RenewMode" value={mode} checked={values.RenewMode === mode} onChange={field('RenewMode').onChange} />
            {t(mode === 'ALL' ? 'UI_CBF_RENEW_ALL' : 'UI_CBF_RENEW_PRINCIPAL')}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('UI_MONTHLY_RATE')} hint={t('UI_CBF_RATE_HINT')}>
          <input {...field('MonthlyRate', decimalOnly(2))} inputMode="decimal" className={INPUT} />
        </Field>
        <Field label={t('UI_LOCK_IN_MONTHS')} hint={t('UI_CBF_LOCK_IN_HINT')}>
          <input {...field('LockInMonths', digitsOnly)} inputMode="numeric" className={INPUT} />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-base text-body">
        <input type="checkbox" checked={values.MoveLoans === '1'}
          onChange={event => setValues(current => ({ ...current, MoveLoans: event.target.checked ? '1' : '0' }))} />
        <span>{t('UI_CBF_RENEW_MOVE_LOANS')}<span className="block text-sm text-muted">{t('UI_CBF_RENEW_MOVE_LOANS_HINT')}</span></span>
      </label>
      <input type="hidden" name="MoveLoans" value={values.MoveLoans} />
      <dl className="grid gap-x-6 gap-y-3 rounded-2xl border border-line bg-elevated p-5 sm:grid-cols-[1fr_max-content]">
        {rows.map(([label, value, working]) => (
          <div key={label} className="contents">
            <dt className="text-base text-body">{label}{working && <span className="block text-sm text-muted">{working}</span>}</dt>
            <dd className="text-right text-base font-medium tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <Field label={t('UI_REMARKS')}>
        <textarea {...field('Remarks')} rows={2} maxLength={500} className={INPUT} />
      </Field>
    </FormDialog>
  )
}

function toCents(scaled: bigint): bigint {
  return ((scaled + BigInt(500)) / BigInt(1000)) * BigInt(1000)
}

// The same as SQL DATEADD(MONTH)
function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const total = month - 1 + months
  const y = year + Math.floor(total / 12)
  const m = total % 12
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
}
