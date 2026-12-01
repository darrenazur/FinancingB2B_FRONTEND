import { formatMoney } from '../../lib/format'
import { t } from '../../lib/captions/t'
import { formatMonth } from './display'
import { share, type Exposure } from '../../lib/business/risk'

const ROW = 'grid items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr_minmax(16rem,auto)]'

// Top 10 borrowers: money still out as % of the portfolio; dashed line = the portfolio limit.
// Over limit (portfolio or equity) = red bar with the words "Over limit", never color alone.
export function ExposureChart({ items, total, equity, maxPortfolioPct, maxEquityPct }: {
  items: Exposure[]; total: bigint; equity: bigint; maxPortfolioPct: number; maxEquityPct: number
}) {
  const top = items.slice(0, 10)
  const scaleMax = Math.max(maxPortfolioPct * 1.5, ...top.map(item => share(item.principal, total)), 1)
  const at = (pct: number) => `${Math.min(100, (pct / scaleMax) * 100)}%`
  return (
    <ul className="flex flex-col gap-3">
      {top.map(item => {
        const pct = share(item.principal, total)
        const eqPct = share(item.principal, equity)
        const over = (maxPortfolioPct > 0 && pct > maxPortfolioPct) || (maxEquityPct > 0 && eqPct > maxEquityPct)
        return (
          <li key={item.partnerId} className={ROW}
            title={t('UI_RISK_BAR_TIP', { name: item.name, amount: formatMoney(item.principal), portfolioPct: String(pct), equityPct: String(eqPct), loans: String(item.loans) })}>
            <span className="truncate text-base text-ink">{item.name}</span>
            <span className="relative h-3 rounded-r bg-elevated">
              <span className={`absolute inset-y-0 left-0 rounded-r ${over ? 'bg-bad' : 'bg-accent'}`} style={{ width: at(pct) }} />
              {maxPortfolioPct > 0 && <span className="absolute -inset-y-1 border-l-2 border-dashed border-muted" style={{ left: at(maxPortfolioPct) }} />}
            </span>
            <span className="text-right text-sm tabular-nums text-body">
              {formatMoney(item.principal)} · {t('UI_RISK_PCT_PORTFOLIO', { pct: String(pct) })} · {t('UI_RISK_PCT_EQUITY', { pct: String(eqPct) })}
              {over && <span className="ml-2 font-semibold text-bad">{t('UI_RISK_OVER_LIMIT')}</span>}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// Days-late buckets: one bar each, as % of the portfolio; not late = blue, late = red, each with its name
export function AgingChart({ buckets, total }: { buckets: { code: string; loans: number; principal: bigint }[]; total: bigint }) {
  return (
    <ul className="flex flex-col gap-3">
      {buckets.map(bucket => {
        const pct = share(bucket.principal, total)
        return (
          <li key={bucket.code} className={ROW}
            title={`${t(`UI_RISK_BUCKET_${bucket.code}`)}: ${formatMoney(bucket.principal)}, ${t('UI_RISK_LOANS_COUNT', { count: String(bucket.loans) })}`}>
            <span className="text-base text-ink">{t(`UI_RISK_BUCKET_${bucket.code}`)}</span>
            <span className="relative h-3 rounded-r bg-elevated">
              <span className={`absolute inset-y-0 left-0 rounded-r ${bucket.code === 'CURRENT' ? 'bg-accent' : 'bg-bad'}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="text-right text-sm tabular-nums text-body">
              {formatMoney(bucket.principal)} · {pct}% · {t('UI_RISK_LOANS_COUNT', { count: String(bucket.loans) })}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// Money coming back per due month: principal (blue) under interest (orange), 2px gap; the biggest month labeled
export function LadderChart({ months, firstLabel }: { months: { month: string; principal: bigint; interest: bigint }[]; firstLabel: string }) {
  const max = months.reduce((top, m) => (m.principal + m.interest > top ? m.principal + m.interest : top), BigInt(1))
  const biggest = months.findIndex(m => m.principal + m.interest === max)
  const h = (value: bigint) => `${share(value, max)}%`
  const label = (month: string) => (month ? formatMonth(month) : firstLabel)
  return (
    <div>
      <div className="mb-8 flex gap-5 text-sm text-body">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-series-1" />{t('UI_PRINCIPAL')}</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-sm bg-series-2" />{t('UI_INTEREST')}</span>
      </div>
      <div className="flex h-56 items-end gap-2 border-b border-line">
        {months.map((m, index) => (
          <div key={m.month || 'past'} className="relative flex h-full flex-1 flex-col justify-end gap-[2px]"
            title={`${label(m.month)}: ${t('UI_PRINCIPAL')} ${formatMoney(m.principal)}, ${t('UI_INTEREST')} ${formatMoney(m.interest)}`}>
            {index === biggest && (
              <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs tabular-nums text-body" style={{ bottom: 'calc(100% + 4px)' }}>
                {formatMoney(max)}
              </span>
            )}
            <span className="rounded-t bg-series-2" style={{ height: h(m.interest) }} />
            <span className="bg-series-1" style={{ height: h(m.principal) }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        {months.map(m => <span key={m.month || 'past'} className="flex-1 truncate text-center text-xs text-muted">{label(m.month)}</span>)}
      </div>
    </div>
  )
}
