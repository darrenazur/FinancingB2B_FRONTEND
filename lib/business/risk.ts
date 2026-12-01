// Business > Risk, from each loan with principal still out (BIZRISKLOAN_VW).
// Money stays in the scaled integers of lib/format; percentages are for display only.
import { sumMoney } from '../format'

type Row = Record<string, string>
const ZERO = BigInt(0)

export interface Exposure { partnerId: number; name: string; loans: number; principal: bigint; daysLate: number }

// One row per borrower, the most owed first; days late = the latest of their loans
export function exposures(rows: Row[]): Exposure[] {
  const byPartner = new Map<number, Exposure>()
  for (const row of rows) {
    const id = Number(row.PartnerProfileID)
    const item = byPartner.get(id) ?? { partnerId: id, name: row.PartnerName ?? '', loans: 0, principal: ZERO, daysLate: 0 }
    item.loans += 1
    item.principal += sumMoney([row.OutstandingPrincipal || '0'])
    item.daysLate = Math.max(item.daysLate, Number(row.DaysLate) || 0)
    byPartner.set(id, item)
  }
  return [...byPartner.values()].sort((a, b) => (b.principal > a.principal ? 1 : b.principal < a.principal ? -1 : 0))
}

// Days-late buckets: each loan once, by its oldest unpaid installment, with all its principal still out
export const BUCKETS = [
  { code: 'CURRENT', from: 0, to: 0 },
  { code: 'D1_30', from: 1, to: 30 },
  { code: 'D31_60', from: 31, to: 60 },
  { code: 'D61_90', from: 61, to: 90 },
  { code: 'D90_PLUS', from: 91, to: Infinity },
] as const

export function aging(rows: Row[]) {
  return BUCKETS.map(bucket => {
    const inBucket = rows.filter(row => {
      const days = Number(row.DaysLate) || 0
      return days >= bucket.from && days <= bucket.to
    })
    return { code: bucket.code, loans: inBucket.length, principal: sumMoney(inBucket.map(row => row.OutstandingPrincipal || '0')) }
  })
}

// part ÷ whole as a percent with 2 decimals (0 when whole is 0)
export const share = (part: bigint, whole: bigint) => (whole > ZERO ? Number((part * BigInt(10000)) / whole) / 100 : 0)

// HHI: the sum of each borrower's share of the portfolio (in %) squared; 10,000 = one borrower holds everything
export const hhi = (items: Exposure[], total: bigint) => Math.round(items.reduce((sum, item) => sum + share(item.principal, total) ** 2, 0))

// PAR30: principal still out on loans more than 30 days late ÷ portfolio
export const par30 = (rows: Row[], total: bigint) =>
  share(sumMoney(rows.filter(row => (Number(row.DaysLate) || 0) > 30).map(row => row.OutstandingPrincipal || '0')), total)

// Add loan: what one borrower would owe after a new loan, against the limits (null when within both)
export interface ExposureCheck { byPartner: Record<number, string>; portfolio: string; equity: string; maxPortfolioPct: number; maxEquityPct: number }
export function overLimit(check: ExposureCheck, partnerId: number, principal: string) {
  const amount = sumMoney([principal])
  const after = sumMoney([check.byPartner[partnerId] ?? '0']) + amount
  const portfolioPct = share(after, sumMoney([check.portfolio]) + amount)
  const equityPct = share(after, sumMoney([check.equity]))
  const over = (check.maxPortfolioPct > 0 && portfolioPct > check.maxPortfolioPct) || (check.maxEquityPct > 0 && equityPct > check.maxEquityPct)
  return over ? { after, portfolioPct, equityPct } : null
}
