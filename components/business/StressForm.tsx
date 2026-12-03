'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { ROW_BUTTON_NEUTRAL } from '../actions/rowButton'
import { INPUT } from '../forms/FormDialog'
import { t } from '../../lib/captions/t'

interface StressFormProps {
  borrowers: { id: number; name: string; amount: string }[]
  top: number; recovery: number; settingRecovery: number; recoveryOptions: number[]
  picked: number[]; from?: string
  // More dropdowns, each one URL parameter (the Monte Carlo VaR inputs); isSetting marks where Reset goes back to
  selects: { param: string; label: string; value: string; options: { value: string; label: string; isSetting?: boolean }[] }[]
}

// Stress test choices. Keeps its own state (so the borrower list keeps its scroll) and puts the choices in the
// address without scrolling the page; the button spins while the server works out the new numbers.
export default function StressForm({ borrowers, top, recovery, settingRecovery, recoveryOptions, picked, from, selects }: StressFormProps) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [topN, setTopN] = useState(top ? String(top) : '')
  const [recoveryPct, setRecoveryPct] = useState(String(recovery))
  const [ticked, setTicked] = useState(() => new Set(picked))
  const [chosen, setChosen] = useState(() => Object.fromEntries(selects.map(s => [s.param, s.value])))

  const go = (params: URLSearchParams) =>
    startTransition(() => router.push(`/business/risk${params.size ? `?${params}` : ''}`, { scroll: false }))
  const run = () => {
    const params = new URLSearchParams()
    if (from) params.set('from', from)
    if (topN) params.set('top', topN)
    params.set('recovery', recoveryPct)
    for (const id of ticked) params.append('pick', String(id))
    for (const [param, value] of Object.entries(chosen)) params.set(param, value)
    go(params)
  }
  const reset = () => {
    setTopN('')
    setRecoveryPct(String(settingRecovery))
    setTicked(new Set())
    setChosen(Object.fromEntries(selects.map(s => [s.param, s.options.find(o => o.isSetting)?.value ?? s.value])))
    go(new URLSearchParams(from ? { from } : {}))
  }
  const toggle = (id: number) => setTicked(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <form onSubmit={event => { event.preventDefault(); run() }} aria-busy={pending}
      className="mb-5 flex flex-col gap-4 rounded-xl border border-line p-4">
      <fieldset disabled={pending} className="flex flex-col gap-4 disabled:opacity-60">
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm text-body">
            {t('UI_RISK_STRESS_TOP_INPUT')}
            <input type="number" min={1} max={borrowers.length} value={topN} onChange={event => setTopN(event.target.value)} className={`${INPUT} w-28`} />
          </label>
          <label className="flex flex-col gap-1 text-sm text-body">
            {t('UI_RISK_STRESS_RECOVERY')}
            <select value={recoveryPct} onChange={event => setRecoveryPct(event.target.value)} className={`${INPUT} w-auto`}>
              {recoveryOptions.map(p => (
                <option key={p} value={p}>{p === settingRecovery ? t('UI_RISK_STRESS_RECOVERY_SETTING', { pct: String(p) }) : t('UI_PCT_VALUE', { pct: String(p) })}</option>
              ))}
            </select>
          </label>
        </div>
        {selects.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium text-ink">{t('UI_RISK_MC_INPUTS')}</p>
            <div className="flex flex-wrap items-end gap-4">
              {selects.map(s => (
                <label key={s.param} className="flex flex-col gap-1 text-sm text-body">
                  {s.label}
                  <select value={chosen[s.param]} onChange={event => setChosen(current => ({ ...current, [s.param]: event.target.value }))}
                    className={`${INPUT} w-auto`}>
                    {s.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
        <div>
          <p className="mb-1 text-sm text-body">{t('UI_RISK_STRESS_PICK')}</p>
          <p className="mb-2 text-xs text-muted">{t('UI_RISK_STRESS_PICK_HINT')}</p>
          <div className="grid max-h-60 gap-1 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">
            {borrowers.map(borrower => (
              <label key={borrower.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm text-body hover:bg-elevated">
                <input type="checkbox" checked={ticked.has(borrower.id)} onChange={() => toggle(borrower.id)} className="h-4 w-4" />
                <span className="truncate">{borrower.name}</span>
                <span className="ml-auto tabular-nums text-muted">{borrower.amount}</span>
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      <div className="flex gap-3">
        <button type="submit" disabled={pending}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-70">
          {pending && (
            <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 3a9 9 0 1 0 9 9" />
            </svg>
          )}
          {t(pending ? 'UI_RISK_STRESS_RUNNING' : 'UI_RISK_STRESS_RUN')}
        </button>
        <button type="button" onClick={reset} disabled={pending} className={ROW_BUTTON_NEUTRAL}>{t('UI_RISK_STRESS_RESET')}</button>
      </div>
    </form>
  )
}
