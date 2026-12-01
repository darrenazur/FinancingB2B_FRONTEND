'use client'

import { useState } from 'react'
import { INPUT } from '../forms/FormDialog'
import { t } from '../../lib/captions/t'

export interface ExposureRow {
  rank: number; partnerId: number; name: string; loans: number; amount: string
  portfolioPct: number; equityPct: number; daysLate: number; over: boolean
}

const TH = 'px-4 py-2 font-medium'
const TD = 'px-4 py-2 tabular-nums text-body'

// Every borrower, not only the top 10: closed at first, a scrollable table with a name search.
// The No. stays the borrower's place in the full list, so a search never renumbers.
export default function ExposureTable({ rows }: { rows: ExposureRow[] }) {
  const [query, setQuery] = useState('')
  const words = query.trim().toLowerCase()
  const shown = words ? rows.filter(row => row.name.toLowerCase().includes(words)) : rows
  return (
    <details className="mt-6 rounded-xl border border-line px-4 py-3">
      <summary className="cursor-pointer text-base font-medium text-accent-strong">
        {t('UI_RISK_ALL_BORROWERS', { count: String(rows.length) })}
      </summary>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)}
        placeholder={t('UI_SEARCH_PARTNERS')} aria-label={t('UI_SEARCH_PARTNERS')} className={`${INPUT} mt-4 sm:w-72`} />
      <div className="mt-4 max-h-96 overflow-auto rounded-xl border border-line bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 bg-surface"><tr className="text-muted">
            <th className={TH}>{t('UI_NO')}</th>
            <th className={TH}>{t('UI_PARTNER')}</th>
            <th className={`${TH} text-right`}>{t('UI_LOANS')}</th>
            <th className={`${TH} text-right`}>{t('UI_OUTSTANDING_PRINCIPAL')}</th>
            <th className={`${TH} text-right`}>{t('UI_RISK_COL_PCT_PORTFOLIO')}</th>
            <th className={`${TH} text-right`}>{t('UI_RISK_COL_PCT_EQUITY')}</th>
            <th className={`${TH} text-right`}>{t('UI_RISK_COL_DAYS_LATE')}</th>
            <th className={TH}>{t('UI_STATUS')}</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {shown.length === 0
              ? <tr><td colSpan={8} className="px-4 py-3 text-muted">{t('UI_NO_MATCHES')}</td></tr>
              : shown.map(row => (
                <tr key={row.partnerId}>
                  <td className={TD}>{row.rank}</td>
                  <td className="px-4 py-2 text-ink">{row.name}</td>
                  <td className={`${TD} text-right`}>{row.loans}</td>
                  <td className={`${TD} text-right font-medium text-ink`}>{row.amount}</td>
                  <td className={`${TD} text-right`}>{row.portfolioPct}%</td>
                  <td className={`${TD} text-right`}>{row.equityPct}%</td>
                  <td className={`${TD} text-right`}>{row.daysLate}</td>
                  <td className="px-4 py-2">{row.over && <span className="font-semibold text-bad">{t('UI_RISK_OVER_LIMIT')}</span>}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}
