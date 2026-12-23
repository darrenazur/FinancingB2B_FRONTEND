// Business > Risk, from each loan with principal still out (BIZRISKLOAN_VW).
// Money stays in the scaled integers of lib/format; percentages are for display only.
import { sumMoney } from '../format'

type Row = Record<string, string>
const ZERO = BigInt(0)

export interface Exposure { partnerId: number; name: string; loans: number; principal: bigint; daysLate: number; grade: string }

// One row per borrower, the most owed first; days late = the latest of their loans
export function exposures(rows: Row[]): Exposure[] {
  const byPartner = new Map<number, Exposure>()
  for (const row of rows) {
    const id = Number(row.PartnerProfileID)
    const item = byPartner.get(id) ?? { partnerId: id, name: row.PartnerName ?? '', loans: 0, principal: ZERO, daysLate: 0, grade: row.Grade || 'NEW' }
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

const MILLION = BigInt(1_000_000)

// Stress test: the top borrowers stop paying the principal still out; recovery % comes off the loss.
// Bank and investor money is still owed in full, so the loss comes out of equity.
export interface StressRow { count: number; lost: bigint; equityAfter: bigint; equityLostPct: number; debtToEquity: number | null }
const keepOf = (recoveryPct: number) => BigInt(Math.round((100 - Math.min(Math.max(recoveryPct, 0), 100)) * 10000))
const ratio = (part: bigint, whole: bigint) => (whole > ZERO ? Number((part * BigInt(100)) / whole) / 100 : null)

export function stress(items: Exposure[], equity: bigint, liabilities: bigint, recoveryPct: number, counts = [1, 3, 5, 10]): StressRow[] {
  const keep = keepOf(recoveryPct)
  return counts.filter(count => count <= items.length).map(count => {
    const lost = (items.slice(0, count).reduce((sum, item) => sum + item.principal, ZERO) * keep) / MILLION
    const equityAfter = equity - lost
    return { count, lost, equityAfter, equityLostPct: share(lost, equity), debtToEquity: ratio(liabilities, equityAfter) }
  })
}

// The fewest top borrowers whose loss (after recovery) reaches equity; null when even all of them do not
export function wipeoutCount(items: Exposure[], equity: bigint, recoveryPct: number): number | null {
  const keep = keepOf(recoveryPct)
  let lost = ZERO
  for (const [index, item] of items.entries()) {
    lost += (item.principal * keep) / MILLION
    if (lost >= equity) return index + 1
  }
  return null
}

// Historical VaR, monthly: net loss rate = (write-offs − investor share) ÷ portfolio for each finished month from
// the start month; VaR = the confidence-percentile rate × today's portfolio. Until minMonths exist, ready = false.
export function monthlyVar(statements: Row[], fromMonth: string, thisMonth: string, confidencePct: number, minMonths: number, portfolio: bigint) {
  const rates = statements
    .filter(row => (row.MonthStart ?? '').slice(0, 7) >= fromMonth && (row.MonthStart ?? '').slice(0, 7) < thisMonth)
    .map(row => ({ portfolio: sumMoney([row.Portfolio || '0']), loss: sumMoney([row.WriteOffs || '0']) - sumMoney([row.InvestorLossShare || '0']) }))
    .filter(month => month.portfolio > ZERO)
    .map(month => ((month.loss > ZERO ? month.loss : ZERO) * MILLION) / month.portfolio)
    .sort((a, b) => (a > b ? 1 : a < b ? -1 : 0))
  const amountAt = (rate: bigint) => (portfolio * rate) / MILLION
  const pct = (rate: bigint) => Number(rate) / 10000
  const worst = rates.at(-1) ?? ZERO
  const at = rates[Math.max(Math.ceil((confidencePct / 100) * rates.length) - 1, 0)] ?? ZERO
  return {
    months: rates.length, ready: rates.length >= minMonths,
    varPct: pct(at), varAmount: amountAt(at), worstPct: pct(worst), worstAmount: amountAt(worst),
  }
}

// ===== Monte Carlo VaR: simulated defaults, not history =====
// Each run draws one shared "economy" shock Z and one shock per borrower; a borrower defaults when
// sqrt(rho)*Z + sqrt(1-rho)*e < inverseNormal(PD) (one-factor model: in a bad run many borrowers fail together).
// Loss = principal x (100 - recovery)%. A fixed seed keeps the result the same on every refresh.
export interface McBorrower { principal: bigint; pdPct: number }
// tail: per borrower, in the order given: their average loss in the worst runs (all add up to shortfall)
// and how often they defaulted there (%)
export interface McResult {
  expectedLoss: bigint; varAmount: bigint; shortfall: bigint; simulations: number
  tail: { shortfall: bigint; failPct: number }[]
}
const CENT = BigInt(1000)   // lib/format money is scaled by 100,000; this turns it into centavos
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

// Chance (%) of defaulting at least once in `months` months, from the chance a month
export function periodPd(pdPct: number, months: number) {
  return (1 - (1 - clamp(pdPct, 0, 100) / 100) ** Math.max(Math.trunc(months) || 1, 1)) * 100
}

// Default chance a month (%) from the credit score (0–100). Each grade's chance sits at the middle of its band
// (cutoffs from the score settings), a straight line runs between middles, and it stays flat past the best and worst.
// Returns the chance and the two middles it came from, so the screen can show the working.
export interface PdPoint { grade: string; at: number; pd: number }
export function scorePd(score: number, cutoffs: { A: number; B: number; C: number; D: number }, pd: Record<'A' | 'B' | 'C' | 'D' | 'E', number>) {
  const mids: PdPoint[] = [
    { grade: 'A', at: (cutoffs.A + 100) / 2, pd: pd.A },
    { grade: 'B', at: (cutoffs.A + cutoffs.B) / 2, pd: pd.B },
    { grade: 'C', at: (cutoffs.B + cutoffs.C) / 2, pd: pd.C },
    { grade: 'D', at: (cutoffs.C + cutoffs.D) / 2, pd: pd.D },
    { grade: 'E', at: cutoffs.D / 2, pd: pd.E },
  ]
  if (score >= mids[0].at) return { pd: mids[0].pd, low: mids[0], high: mids[0] }
  for (let k = 1; k < mids.length; k++) {
    const high = mids[k - 1]
    const low = mids[k]
    if (score >= low.at) return { pd: low.pd + ((high.pd - low.pd) * (score - low.at)) / (high.at - low.at), low, high }
  }
  const last = mids[mids.length - 1]
  return { pd: last.pd, low: last, high: last }
}

function seeded(seed: number) {   // mulberry32
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = Math.imul(a ^ (a >>> 15), a | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}
const gaussian = (next: () => number) => Math.sqrt(-2 * Math.log(next() || 1e-12)) * Math.cos(2 * Math.PI * next())

// Inverse of the standard normal distribution: Acklam's approximation, error about 1e-9
function inverseNormal(p: number) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239]
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572]
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
  const tail = (q: number) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)))
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)))
  const q = p - 0.5
  const r = q * q
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
}

export function monteCarloVar(borrowers: McBorrower[], options: {
  horizonMonths: number; correlationPct: number; recoveryPct: number; confidencePct: number; simulations: number
}): McResult {
  const keep = (100 - clamp(options.recoveryPct, 0, 100)) / 100
  const rho = clamp(options.correlationPct, 0, 99) / 100
  const months = Math.max(Math.trunc(options.horizonMonths) || 1, 1)
  const runs = clamp(Math.trunc(options.simulations) || 10000, 1000, 100000)
  const items = borrowers.map(borrower => {
    const pd = periodPd(borrower.pdPct, months) / 100
    return { cents: Number(borrower.principal / CENT), limit: pd <= 0 ? -Infinity : pd >= 1 ? Infinity : inverseNormal(pd) }
  })
  const shared = Math.sqrt(rho)
  const own = Math.sqrt(1 - rho)
  // The same seed gives the same runs, so a second pass can look inside the worst ones
  const simulate = (onDefault?: (run: number, index: number) => void) => {
    const next = seeded(20261203)
    const losses = new Float64Array(runs)   // centavos
    for (let run = 0; run < runs; run++) {
      const economy = gaussian(next)
      let lost = 0
      for (let index = 0; index < items.length; index++) {
        if (shared * economy + own * gaussian(next) < items[index].limit) {
          lost += items[index].cents
          onDefault?.(run, index)
        }
      }
      losses[run] = Math.round(lost * keep)
    }
    return losses
  }
  const losses = simulate()
  const sorted = losses.slice().sort()
  const at = Math.max(Math.ceil((clamp(options.confidencePct, 50, 99.9) / 100) * runs) - 1, 0)
  const worst = sorted.subarray(at)
  const average = (values: Float64Array) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1)
  const money = (cents: number) => BigInt(Math.round(cents)) * CENT
  // Worst runs: every run above the VaR, and runs exactly at it share the places left, so they are exactly worst.length runs
  const cut = sorted[at] ?? 0
  let above = 0
  let ties = 0
  for (const value of losses) { if (value > cut) above++; else if (value === cut) ties++ }
  const tieWeight = ties ? (worst.length - above) / ties : 0
  const tailLoss = new Float64Array(items.length)
  const tailDefaults = new Float64Array(items.length)
  simulate((run, index) => {
    const weight = losses[run] > cut ? 1 : losses[run] === cut ? tieWeight : 0
    if (weight) {
      tailLoss[index] += weight * items[index].cents * keep
      tailDefaults[index] += weight
    }
  })
  const tail = items.map((_, index) => ({
    shortfall: money(tailLoss[index] / (worst.length || 1)),
    failPct: Math.round((tailDefaults[index] / (worst.length || 1)) * 10000) / 100,
  }))
  return { expectedLoss: money(average(losses)), varAmount: money(cut), shortfall: money(average(worst)), simulations: runs, tail }
}

// ===== Phase 2: location, linked borrowers, collection rate =====

// Principal still out per province and city (BIZRISKLOAN_VW), the most first; '' = not set on the partner
export function locations(rows: Row[]) {
  const byPlace = new Map<string, { province: string; city: string; borrowers: Set<string>; principal: bigint }>()
  for (const row of rows) {
    const province = row.ProvinceName ?? ''
    const city = row.CityName ?? ''
    const key = `${province}|${city}`
    const item = byPlace.get(key) ?? { province, city, borrowers: new Set<string>(), principal: ZERO }
    item.borrowers.add(row.PartnerProfileID ?? '')
    item.principal += sumMoney([row.OutstandingPrincipal || '0'])
    byPlace.set(key, item)
  }
  return [...byPlace.values()]
    .map(item => ({ province: item.province, city: item.city, borrowers: item.borrowers.size, principal: item.principal }))
    .sort((a, b) => (b.principal > a.principal ? 1 : b.principal < a.principal ? -1 : 0))
}

// Borrowers grouped by who recommended them, matched as typed (spaces and capitals ignored); '' = no one recorded.
// Also the co-makers on these loans who are borrowers with principal out themselves.
export function linked(rows: Row[]) {
  const byName = new Map<string, { name: string; borrowers: Set<string>; principal: bigint }>()
  for (const row of rows) {
    const name = (row.RecommendedBy ?? '').trim().replace(/\s+/g, ' ')
    const key = name.toLowerCase()
    const item = byName.get(key) ?? { name, borrowers: new Set<string>(), principal: ZERO }
    item.borrowers.add(row.PartnerProfileID ?? '')
    item.principal += sumMoney([row.OutstandingPrincipal || '0'])
    byName.set(key, item)
  }
  const groups = [...byName.values()]
    .map(item => ({ name: item.name, borrowers: item.borrowers.size, principal: item.principal }))
    .sort((a, b) => (a.name === '' ? 1 : b.name === '' ? -1 : b.principal > a.principal ? 1 : b.principal < a.principal ? -1 : 0))
  const withCoMakers = rows.filter(row => (Number(row.CoMakersWhoOwe) || 0) > 0)
  return { groups, coMakers: withCoMakers.reduce((sum, row) => sum + Number(row.CoMakersWhoOwe), 0), coMakerLoans: withCoMakers.length }
}

// Collection rate per due month from the start month (BIZCOLLECTIONRATE_VW), oldest first; extended loans apart
export interface CollectionMonth { month: string; installments: number; due: bigint; onTime: bigint; collected: bigint }
export function collectionRate(rows: Row[], fromMonth: string) {
  const pick = (extended: boolean) => rows
    .filter(row => (row.MonthStart ?? '').slice(0, 7) >= fromMonth && (row.Extended === '1') === extended)
    .map(row => ({
      month: row.MonthStart ?? '', installments: Number(row.Installments) || 0,
      due: sumMoney([row.DueAmt || '0']), onTime: sumMoney([row.OnTimeAmt || '0']), collected: sumMoney([row.CollectedAmt || '0']),
    }))
    .sort((a, b) => a.month.localeCompare(b.month))
  const normal = pick(false)
  const sum = (key: 'due' | 'onTime' | 'collected') => normal.reduce((total, month) => total + month[key], ZERO)
  return { normal, extended: pick(true), due: sum('due'), onTime: sum('onTime'), collected: sum('collected') }
}
