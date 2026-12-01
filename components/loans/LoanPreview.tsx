'use client'

import { useState, useTransition } from 'react'
import { previewLoan } from '../../app/loans/actions'
import { formatDate, formatMoney, sumMoney } from '../../lib/format'
import { ROW_BUTTON_NEUTRAL } from '../actions/rowButton'
import { t } from '../../lib/captions/t'

type Row = Record<string, string>
const rate = (value: string) => `${Number(Number(value).toFixed(2))}%`

// Add loan > Preview payment terms: the API works out the plan the save would make (same formula). Nothing is saved.
// The panel shows only for the inputs it was made from: change any of them and it goes away.
export default function LoanPreview({ input, termLabel }: { input: Record<string, string>; termLabel: string }) {
  const key = JSON.stringify(input)
  const [result, setResult] = useState<{ key: string; rows?: Row[]; error?: string } | null>(null)
  const [pending, startTransition] = useTransition()
  const ready = Boolean(input.PrincipalAmt && input.InterestRate && input.TermTypeID && input.TenureDurationID && input.SettlementStructID)
  const shown = result?.key === key ? result : null
  const run = () => startTransition(async () => {
    const answer = await previewLoan(input)
    setResult(answer.ok ? { key, rows: answer.rows } : { key, error: answer.error })
  })

  const rows = shown?.rows ?? []
  const first = rows[0]
  const amounts = rows.map(row => sumMoney([row.PrincipalAmt, row.InterestAmt]))
  const sameAmount = amounts.length > 0 && amounts.every(value => value === amounts[0])

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-elevated p-5">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={run} disabled={!ready || pending} className={ROW_BUTTON_NEUTRAL}>
          {t('UI_PREVIEW_TERMS')}
        </button>
        {!ready && <span className="text-sm text-muted">{t('UI_PREVIEW_NEED_FIELDS')}</span>}
      </div>
      {shown?.error && <p className="text-sm text-bad">{shown.error}</p>}
      {first && (
        <>
          <p className="text-base font-semibold text-ink">{t('UI_PREVIEW_TITLE')}</p>
          <dl className="grid gap-x-8 gap-y-2 text-base sm:grid-cols-2">
            <div className="flex justify-between gap-4"><dt className="text-body">{t('UI_TOTAL_TO_PAY')}</dt>
              <dd className="text-right font-medium tabular-nums text-ink">{t('UI_TOTAL_TO_PAY_VALUE', {
                total: formatMoney(sumMoney([first.TotalPrincipal, first.TotalInterest])),
                principal: formatMoney(first.TotalPrincipal), interest: formatMoney(first.TotalInterest) })}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-body">{t('UI_INSTALLMENTS')}</dt>
              <dd className="text-right font-medium tabular-nums text-ink">{sameAmount
                ? t('UI_INSTALLMENTS_OF', { count: amounts.length, term: termLabel, amount: formatMoney(amounts[0]) })
                : t('UI_INSTALLMENTS_COUNT', { count: amounts.length, term: termLabel })}</dd></div>
            {sumMoney([first.FeeAmt]) > BigInt(0) && (
              <div className="flex justify-between gap-4"><dt className="text-body">{t('UI_PROCESSING_FEE')}</dt>
                <dd className="text-right font-medium tabular-nums text-ink">{formatMoney(first.FeeAmt)}</dd></div>
            )}
            <div className="flex justify-between gap-4"><dt className="text-body">{t('UI_PREVIEW_NET')}</dt>
              <dd className="text-right font-medium tabular-nums text-ink">{formatMoney(first.NetProceeds)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-body">{t('UI_EFFECTIVE_INTEREST_RATE')}</dt>
              <dd className="text-right font-medium tabular-nums text-ink">{t('UI_EFFECTIVE_RATE_VALUE', {
                month: rate(first.EffectiveRate), year: rate(String(Number(first.EffectiveRate) * 12)) })}</dd></div>
          </dl>
          <p className="text-sm text-muted">{t('UI_EFFECTIVE_RATE_NOTE')}</p>
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-muted">
                <th className="px-4 py-2 font-medium">{t('UI_NO')}</th>
                <th className="px-4 py-2 font-medium">{t('UI_DUE')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('UI_PRINCIPAL')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('UI_INTEREST')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('UI_TOTAL')}</th>
                <th className="px-4 py-2 text-right font-medium">{t('UI_BALANCE')}</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map(row => (
                  <tr key={row.InstallmentNo}>
                    <td className="px-4 py-2 text-ink">{row.InstallmentNo}</td>
                    <td className="px-4 py-2 text-body">{formatDate(row.DueDate)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-body">{formatMoney(row.PrincipalAmt)}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-body">{formatMoney(row.InterestAmt)}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-ink">{formatMoney(sumMoney([row.PrincipalAmt, row.InterestAmt]))}</td>
                    <td className="px-4 py-2 text-right tabular-nums text-body">{formatMoney(row.RemainingBal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
