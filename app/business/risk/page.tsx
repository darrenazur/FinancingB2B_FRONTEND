import Link from 'next/link'
import { redirect } from 'next/navigation'
import { formatMonth } from '../../../components/business/display'
import MonthPicker from '../../../components/business/MonthPicker'
import { AgingChart, ExposureChart, LadderChart } from '../../../components/business/RiskCharts'
import {
  BorrowersTable, CollectionTable, GradesTable, LadderTable, LinkedTable, McBorrowersTable, PlacesTable, StressTable,
  type BorrowerRow, type CollectionRow, type McRow, type StressTableRow,
} from '../../../components/business/RiskTables'
import StressForm from '../../../components/business/StressForm'
import PageHeader from '../../../components/PageHeader'
import StatCard from '../../../components/StatCard'
import { getBizSettings, getCollectionRate, getDashboard, getRiskLoans, getSchedule, getStatements } from '../../../lib/api/business'
import { getPartnerScoreRows } from '../../../lib/api/financing'
import { getCurrentUser } from '../../../lib/api/session'
import {
  aging, collectionRate, exposures, hhi, linked, locations, monteCarloVar, monthlyVar, par30, periodPd, scorePd, share, stress, wipeoutCount,
  type CollectionMonth, type Exposure,
} from '../../../lib/business/risk'
import { num, toScale } from '../../../lib/credit/score'
import { formatMoney, manilaToday, sumMoney } from '../../../lib/format'
import { can } from '../../../lib/permissions'
import { t } from '../../../lib/captions/t'

const SECTION = 'mb-8 rounded-2xl border border-line bg-surface p-6'
const ZERO = BigInt(0)
// Money (scaled bigint) as a plain number, only for sorting a table
const sortValue = (amount: bigint) => Number(amount)

// A short explanation in everyday words under each section, for the owner and for investors
function Plain({ code, values }: { code: string; values?: Record<string, unknown> }) {
  return (
    <p className="mb-4 rounded-lg bg-elevated px-3 py-2 text-sm text-body">
      <span className="font-medium text-ink">{t('UI_RISK_PLAIN')}</span>{' '}{t(code, values)}
    </p>
  )
}

// Where the money is exposed: largest borrowers, late loans, and money coming back each month
export default async function RiskPage({ searchParams }: {
  searchParams: Promise<{ from?: string; top?: string; recovery?: string; pick?: string | string[]
    corr?: string; months?: string; pdx?: string; sims?: string; conf?: string; pdb?: string }>
}) {
  const { from, top, recovery, pick, corr, months, pdx, sims, conf, pdb } = await searchParams
  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'business.view')) redirect('/dashboard')

  const [loans, dashboard, schedule, settings, statements, collections, scoreRows] = await Promise.all([
    getRiskLoans(), getDashboard(), getSchedule(), getBizSettings(), getStatements(), getCollectionRate(), getPartnerScoreRows(),
  ])
  const items = exposures(loans)
  const total = items.reduce((sum, item) => sum + item.principal, ZERO)
  const equity = sumMoney([dashboard?.Equity || '0'])
  const maxPortfolioPct = Number(settings.RISK_MAX_BORROWER_PORTFOLIO_PCT) || 0
  const maxEquityPct = Number(settings.RISK_MAX_BORROWER_EQUITY_PCT) || 0
  const topShare = (count: number) => items.slice(0, count).reduce((sum, item) => sum + item.principal, ZERO)
  const largest = items[0]?.principal ?? ZERO
  // Same over-limit rule as ExposureChart (portfolio % or equity % above its setting): change both together
  const allRows: BorrowerRow[] = items.map((item, index) => {
    const pct = share(item.principal, total)
    const eqPct = share(item.principal, equity)
    return {
      rank: index + 1, partnerId: item.partnerId, name: item.name, grade: item.grade, loans: item.loans,
      amount: formatMoney(item.principal), amountValue: sortValue(item.principal),
      portfolioPct: pct, equityPct: eqPct, daysLate: item.daysLate,
      over: (maxPortfolioPct > 0 && pct > maxPortfolioPct) || (maxEquityPct > 0 && eqPct > maxEquityPct),
    }
  })

  // Stress test and VaR (settings: RISK_STRESS_RECOVERY_PCT, RISK_VAR_CONFIDENCE_PCT, RISK_VAR_MIN_MONTHS, RISK_VAR_START_YYYYMM)
  // Recovery: ?recovery= (0–100) tries a value on this page only; otherwise the setting
  const settingRecovery = Number(settings.RISK_STRESS_RECOVERY_PCT) || 0
  const askedRecovery = Number(recovery)
  const recoveryPct = recovery && askedRecovery >= 0 && askedRecovery <= 100 ? askedRecovery : settingRecovery
  const recoveryOptions = [...new Set([0, 10, 25, 50, 75, settingRecovery, recoveryPct])].sort((a, b) => a - b)
  // ?top=N adds a row; ?pick=<partner id> (many) tests chosen borrowers together
  const topN = Math.trunc(Number(top))
  const customTop = topN >= 1 && topN <= items.length ? topN : 0
  const counts = [...new Set([1, 3, 5, 10, ...(customTop ? [customTop] : [])])].sort((a, b) => a - b)
  const pickedIds = new Set((Array.isArray(pick) ? pick : pick ? [pick] : []).map(Number).filter(Number.isInteger))
  const picked = items.filter(item => pickedIds.has(item.partnerId))
  const liabilities = sumMoney([dashboard?.BankDebt || '0', dashboard?.InvestorDebt || '0'])
  const stressRows = stress(items, equity, liabilities, recoveryPct, counts)
  const pickedRow = picked.length ? stress(picked, equity, liabilities, recoveryPct, [picked.length])[0] : null
  const wipeout = wipeoutCount(items, equity, recoveryPct)
  // A URL value in range tries it on this page only; otherwise the setting
  const fromUrl = (raw: string | undefined, low: number, high: number, fallback: number) => {
    const value = Number(raw)
    return raw && Number.isFinite(value) && value >= low && value <= high ? value : fallback
  }
  const settingConfidence = Number(settings.RISK_VAR_CONFIDENCE_PCT) || 95
  const settingCorrelation = Number(settings.RISK_MC_CORRELATION_PCT) || 0
  const settingMonths = Math.max(Math.trunc(Number(settings.RISK_MC_HORIZON_MONTHS)) || 1, 1)
  const settingSims = Number(settings.RISK_MC_SIMULATIONS) || 10000
  const confidence = fromUrl(conf, 50, 99.9, settingConfidence)
  const minMonths = Number(settings.RISK_VAR_MIN_MONTHS) || 12
  const startCode = String(Math.trunc(Number(settings.RISK_VAR_START_YYYYMM) || 202611))
  const varFrom = `${startCode.slice(0, 4)}-${startCode.slice(4, 6)}`
  const risk = monthlyVar(statements, varFrom, manilaToday().slice(0, 7), confidence, minMonths, total)
  const debtToEquity = (value: number | null) => (value === null ? t('UI_RISK_STRESS_WIPED') : `${value}x`)

  // Monte Carlo VaR: default chance a month (settings RISK_MC_PD_<grade>_PCT; no score yet = NEW).
  // By credit score (setting RISK_MC_PD_BY_SCORE = 1, the default): each grade's chance sits at the middle of its
  // score band and a borrower between two middles gets the chance in between (scorePd). By grade (0): the grade's chance.
  const mcCorrelation = fromUrl(corr, 0, 99, settingCorrelation)
  const mcMonths = Math.trunc(fromUrl(months, 1, 60, settingMonths))
  const pdTimes = fromUrl(pdx, 0, 10, 1)
  const mcSims = Math.trunc(fromUrl(sims, 1000, 100000, settingSims))
  const pct2 = (value: number) => t('UI_PCT_VALUE', { pct: String(Math.round(value * 100) / 100) })
  // A missing or blank setting = by score
  const settingPdBasis = (settings.RISK_MC_PD_BY_SCORE ?? '').trim() !== '' && Number(settings.RISK_MC_PD_BY_SCORE) === 0 ? 0 : 1
  const byScore = fromUrl(pdb, 0, 1, settingPdBasis) === 0 ? 0 : 1
  const gradePd = (grade: string) => Number(settings['RISK_MC_PD_' + grade + '_PCT'] ?? settings.RISK_MC_PD_NEW_PCT) || 0
  const gradeSet = { A: gradePd('A'), B: gradePd('B'), C: gradePd('C'), D: gradePd('D'), E: gradePd('E') }
  const scoreById = new Map(scoreRows.map(row => [Number(row.PartnerProfileID), row]))
  // The chance a month before the ×test multiplier, the score shown, and the working in words
  const pdFor = (item: Exposure) => {
    const row = scoreById.get(item.partnerId)
    const score = row && item.grade !== 'NEW' && row.CreditScore !== null && row.CreditScore !== '' ? Number(row.CreditScore) : null
    const finalScore = row ? Number(row.FinalScore) : NaN
    if (item.grade === 'NEW') return { pd: gradePd('NEW'), score: null, working: t('UI_RISK_MC_PD_NEW') }
    if (!byScore || !row || !Number.isFinite(finalScore)) {
      return { pd: gradePd(item.grade), score, working: t('UI_RISK_MC_PD_GRADE_ONLY', { grade: item.grade }) }
    }
    const cut = { A: num(row.GradeA), B: num(row.GradeB), C: num(row.GradeC), D: num(row.GradeD) }
    const found = scorePd(finalScore, cut, gradeSet)
    // How far along from the lower grade's middle to the higher one's: the share of the gap the score has covered
    const along = found.low === found.high ? 0 : Math.round(((finalScore - found.low.at) / (found.high.at - found.low.at)) * 100)
    const shown = score === null ? toScale(row, finalScore) : String(score)
    const working = along === 0 || along === 100
      ? t('UI_RISK_MC_PD_FLAT', { score: shown, grade: (along === 100 ? found.high : found.low).grade, pd: pct2((along === 100 ? found.high : found.low).pd) })
      : t('UI_RISK_MC_PD_WORKING', {
          score: shown, along: String(along),
          lowGrade: found.low.grade, lowPd: pct2(found.low.pd), highGrade: found.high.grade, highPd: pct2(found.high.pd),
        })
    return { pd: found.pd, score, working }
  }
  const pdInfo = items.map(pdFor)
  const pdOf = (index: number) => Math.min(pdInfo[index].pd * pdTimes, 100)
  const grades = ['A', 'B', 'C', 'D', 'E', 'NEW'].map((grade, key) => {
    const inGrade = items.map((item, index) => ({ item, index })).filter(({ item }) => item.grade === grade)
    const principal = inGrade.reduce((sum, { item }) => sum + item.principal, ZERO)
    // Average chance used, weighted by principal still out (a bigger loan counts more)
    const weighted = (value: (index: number) => number) => principal > ZERO
      ? inGrade.reduce((sum, { item, index }) => sum + value(index) * Number(item.principal), 0) / Number(principal)
      : 0
    return {
      key, grade, borrowers: inGrade.length, amount: formatMoney(principal), amountValue: sortValue(principal),
      pdSet: Math.min(gradePd(grade) * pdTimes, 100), pdUsed: weighted(pdOf), period: weighted(index => periodPd(pdOf(index), mcMonths)),
    }
  }).filter(row => row.borrowers > 0)
  const mc = monteCarloVar(items.map((item, index) => ({ principal: item.principal, pdPct: pdOf(index) })), {
    horizonMonths: mcMonths, correlationPct: mcCorrelation, recoveryPct, confidencePct: confidence, simulations: mcSims,
  })
  // Monte Carlo VaR by borrower: who drives the worst runs (the table sorts by contribution, the biggest first)
  const keepPct = 100 - recoveryPct
  const byBorrower = items.map((item, index) => {
    const period = periodPd(pdOf(index), mcMonths)
    const expected = BigInt(Math.round(Number(item.principal / BigInt(1000)) * (period / 100) * (keepPct / 100))) * BigInt(1000)
    return { item, index, period, expected, ...mc.tail[index] }
  })
  const mcRows: McRow[] = byBorrower.map(({ item, index, period, expected, shortfall, failPct }) => ({
    partnerId: item.partnerId, name: item.name, grade: item.grade, creditScore: pdInfo[index].score,
    pd: pdOf(index), pdWorking: pdInfo[index].working,
    amount: formatMoney(item.principal), amountValue: sortValue(item.principal), period,
    expected: formatMoney(expected), expectedValue: sortValue(expected),
    expectedWorking: t('UI_RISK_MC_EL_WORKING', { principal: formatMoney(item.principal), chance: pct2(period), keep: pct2(keepPct) }),
    failPct, contribution: formatMoney(shortfall), contributionValue: sortValue(shortfall), share: share(shortfall, mc.shortfall),
  }))

  // Phase 2: where borrowers are, who links them, and how much comes in on time (from the VaR start month)
  const places = locations(loans)
  const placeName = (row: { province: string; city: string }) =>
    [row.province, row.city].filter(Boolean).join(', ') || t('UI_RISK_NO_LOCATION')
  const links = linked(loans)
  const collection = collectionRate(collections, varFrom)
  const graceDays = Number(settings.SCORE_GRACE_DAYS) || 0

  // Dropdown choices: the usual values plus the setting (marked) and the current one
  const choices = (base: number[], setting: number | null, current: number, label: (n: number) => string) =>
    [...new Set([...base, ...(setting === null ? [] : [setting]), current])].sort((a, b) => a - b)
      .map(n => ({ value: String(n), label: n === setting ? t('UI_SETTING_MARK', { value: label(n) }) : label(n), isSetting: n === setting }))
  const pctLabel = (n: number) => t('UI_PCT_VALUE', { pct: String(n) })
  const mcSelects = [
    { param: 'pdb', label: t('UI_RISK_MC_PD_BASIS'), value: String(byScore),
      options: choices([0, 1], settingPdBasis, byScore, n => t(n ? 'UI_RISK_MC_PD_BY_SCORE' : 'UI_RISK_MC_PD_BY_GRADE')) },
    { param: 'corr', label: t('UI_RISK_MC_CORRELATION'), value: String(mcCorrelation), options: choices([0, 15, 30, 50], settingCorrelation, mcCorrelation, pctLabel) },
    { param: 'months', label: t('UI_RISK_MC_HORIZON'), value: String(mcMonths), options: choices([1, 3, 6, 12], settingMonths, mcMonths, n => t('UI_RISK_MC_MONTHS_VALUE', { months: String(n) })) },
    { param: 'pdx', label: t('UI_RISK_MC_TIMES'), value: String(pdTimes), options: choices([0.5, 1, 2, 3], 1, pdTimes, n => t('UI_RISK_MC_TIMES_VALUE', { times: String(n) })) },
    { param: 'sims', label: t('UI_RISK_MC_SIMULATIONS'), value: String(mcSims), options: choices([1000, 10000, 50000, 100000], settingSims, mcSims, n => n.toLocaleString('en')) },
    { param: 'conf', label: t('UI_RISK_CONFIDENCE'), value: String(confidence), options: choices([90, 95, 99], settingConfidence, confidence, pctLabel) },
  ]

  // Ladder: everything due before the start month in one first column, then the start month on (months with money only).
  // Start = ?from=YYYY-MM, else this month. Nothing is dropped, so the total is the same whatever the start.
  const thisMonth = manilaToday().slice(0, 7)
  const monthOf = (row: Record<string, string>) => (row.MonthStart ?? '').slice(0, 7)
  const start = from && /^\d{4}-\d{2}$/.test(from) ? from : thisMonth
  const scheduleMonths = [...new Set(schedule.map(monthOf).filter(Boolean))].sort()
  const firstLabel = start === thisMonth ? t('UI_RISK_PAST_DUE') : t('UI_RISK_DUE_BEFORE', { month: formatMonth(`${start}-01`) })
  const past = schedule.filter(row => monthOf(row) < start)
  const pastDue = { month: '', principal: sumMoney(past.map(row => row.PrincipalDue || '0')), interest: sumMoney(past.map(row => row.InterestDue || '0')) }
  const ahead = schedule.filter(row => monthOf(row) >= start)
    .sort((a, b) => (a.MonthStart ?? '').localeCompare(b.MonthStart ?? ''))
    .map(row => ({ month: row.MonthStart ?? '', principal: sumMoney([row.PrincipalDue || '0']), interest: sumMoney([row.InterestDue || '0']) }))
  const ladder = [pastDue, ...ahead].filter(m => m.principal + m.interest > ZERO)
  // Next 3 months always counts from this month, whatever the picker shows
  const next3 = sumMoney(schedule.filter(row => monthOf(row) >= thisMonth).sort((a, b) => monthOf(a).localeCompare(monthOf(b)))
    .slice(0, 3).flatMap(row => [row.PrincipalDue || '0', row.InterestDue || '0']))

  // Table rows, display-ready (the tables search, filter and sort them in the browser)
  const placeRows = places.map((row, key) => ({
    key, province: row.province || t('UI_RISK_NO_LOCATION'), city: row.city || t('UI_RISK_NO_LOCATION'), borrowers: row.borrowers,
    amount: formatMoney(row.principal), amountValue: sortValue(row.principal), pct: share(row.principal, total),
  }))
  const linkRows = links.groups.map((row, key) => ({
    key, name: row.name || t('UI_RISK_NO_RECOMMENDER'), borrowers: row.borrowers,
    amount: formatMoney(row.principal), amountValue: sortValue(row.principal), pct: share(row.principal, total),
  }))
  const deValue = (value: number | null) => (value === null ? Number.MAX_SAFE_INTEGER : value)
  const stressTableRows: StressTableRow[] = [
    {
      key: 0, scenario: t('UI_RISK_STRESS_NOW'), lost: '—', lostValue: 0, equityAfter: formatMoney(equity), equityAfterValue: sortValue(equity),
      equityLostPct: null, ...(() => {
        const now = equity > ZERO ? Number((liabilities * BigInt(100)) / equity) / 100 : null
        return { debtToEquity: debtToEquity(now), debtToEquityValue: deValue(now) }
      })(),
    },
    ...stressRows.map(row => ({
      key: row.count, scenario: t('UI_RISK_STRESS_TOP', { count: String(row.count) }), lost: formatMoney(row.lost), lostValue: sortValue(row.lost),
      equityAfter: formatMoney(row.equityAfter), equityAfterValue: sortValue(row.equityAfter), equityLostPct: row.equityLostPct,
      debtToEquity: debtToEquity(row.debtToEquity), debtToEquityValue: deValue(row.debtToEquity),
    })),
    ...(pickedRow ? [{
      key: 100000, scenario: t('UI_RISK_STRESS_PICKED', { count: String(pickedRow.count) }), lost: formatMoney(pickedRow.lost), lostValue: sortValue(pickedRow.lost),
      equityAfter: formatMoney(pickedRow.equityAfter), equityAfterValue: sortValue(pickedRow.equityAfter), equityLostPct: pickedRow.equityLostPct,
      debtToEquity: debtToEquity(pickedRow.debtToEquity), debtToEquityValue: deValue(pickedRow.debtToEquity), picked: true,
    }] : []),
  ]
  const collectionRows = (rows: CollectionMonth[]): CollectionRow[] => rows.map((row, key) => ({
    key, month: formatMonth(row.month), monthSort: row.month, installments: row.installments,
    due: formatMoney(row.due), dueValue: sortValue(row.due), onTime: formatMoney(row.onTime), onTimeValue: sortValue(row.onTime),
    onTimePct: share(row.onTime, row.due), collected: formatMoney(row.collected), collectedValue: sortValue(row.collected),
    collectedPct: share(row.collected, row.due),
  }))
  const ladderRows = ladder.map((m, key) => ({
    key, month: m.month ? formatMonth(m.month) : firstLabel,
    principal: formatMoney(m.principal), principalValue: sortValue(m.principal),
    interest: formatMoney(m.interest), interestValue: sortValue(m.interest),
    total: formatMoney(m.principal + m.interest), totalValue: sortValue(m.principal + m.interest),
  }))
  const pdNoteValues = {
    a: String(gradeSet.A), b: String(gradeSet.B), c: String(gradeSet.C), d: String(gradeSet.D), e: String(gradeSet.E), new: String(gradePd('NEW')),
  }

  return (
    <>
      <Link href="/business" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline">
        {t('UI_BUSINESS')}
      </Link>
      <PageHeader title={t('UI_RISK')} description={t('UI_RISK_DESCRIPTION')} />

      <section className="mb-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label={t('UI_RISK_LARGEST')} value={`${share(largest, total)}%`} hint={t('UI_RISK_SHARE_HINT', { amount: formatMoney(largest), total: formatMoney(total) })} />
        <StatCard label={t('UI_RISK_LARGEST_EQUITY')} value={`${share(largest, equity)}%`} hint={t('UI_RISK_SHARE_HINT', { amount: formatMoney(largest), total: formatMoney(equity) })} />
        <StatCard label={t('UI_RISK_TOP5')} value={`${share(topShare(5), total)}%`} hint={t('UI_RISK_TOP10_HINT', { pct: String(share(topShare(10), total)) })} />
        <StatCard label={t('UI_RISK_HHI')} value={String(hhi(items, total))} hint={t('UI_RISK_HHI_HINT')} />
        <StatCard label={t('UI_RISK_PAR30')} value={`${par30(loans, total)}%`} hint={t('UI_RISK_PAR30_HINT')} />
        <StatCard label={t('UI_RISK_NEXT3')} value={formatMoney(next3)} hint={t('UI_RISK_NEXT3_HINT')} />
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_EXPOSURE')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_EXPOSURE_NOTE', { maxPortfolio: String(maxPortfolioPct), maxEquity: String(maxEquityPct) })}</p>
        <Plain code="UI_RISK_PLAIN_EXPOSURE" />
        {items.length === 0
          ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p>
          : <>
              <ExposureChart items={items} total={total} equity={equity} maxPortfolioPct={maxPortfolioPct} maxEquityPct={maxEquityPct} />
              <BorrowersTable rows={allRows} />
            </>}
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_LOCATION')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_LOCATION_NOTE')}</p>
        <Plain code="UI_RISK_PLAIN_LOCATION" />
        {places.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : (
          <>
            <div className="mb-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard label={t('UI_RISK_LOCATION_TOP')} value={pct2(share(places[0].principal, total))}
                hint={t('UI_RISK_LOCATION_TOP_HINT', { place: placeName(places[0]), amount: formatMoney(places[0].principal), total: formatMoney(total) })} />
            </div>
            <PlacesTable rows={placeRows} />
          </>
        )}
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_LINKED')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_LINKED_NOTE')}</p>
        <Plain code="UI_RISK_PLAIN_LINKED" />
        {links.groups.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : <LinkedTable rows={linkRows} />}
        <p className="mt-3 text-sm text-body">
          {links.coMakers > 0
            ? t('UI_RISK_COMAKERS_WHO_OWE', { count: String(links.coMakers), loans: String(links.coMakerLoans) })
            : t('UI_RISK_COMAKERS_NONE')}
        </p>
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_STRESS')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_STRESS_NOTE', { recovery: String(recoveryPct) })}</p>
        <Plain code="UI_RISK_PLAIN_STRESS" />
        <StressForm
          borrowers={items.map(item => ({ id: item.partnerId, name: item.name, amount: formatMoney(item.principal) }))}
          top={customTop} recovery={recoveryPct} settingRecovery={settingRecovery} recoveryOptions={recoveryOptions}
          picked={[...pickedIds]} from={from} selects={mcSelects}
        />
        <div className="mb-5 grid gap-5 sm:grid-cols-2">
          <StatCard label={t('UI_RISK_WIPEOUT')} value={wipeout === null ? t('UI_RISK_WIPEOUT_NONE') : String(wipeout)}
            hint={t('UI_RISK_WIPEOUT_HINT', { equity: formatMoney(equity) })} />
          {risk.ready
            ? <StatCard label={t('UI_RISK_VAR', { confidence: String(confidence) })} value={formatMoney(risk.varAmount)}
                hint={t('UI_RISK_VAR_HINT', { confidence: String(confidence), pct: String(risk.varPct), months: String(risk.months), from: formatMonth(`${varFrom}-01`) })} />
            : <StatCard label={t('UI_RISK_VAR', { confidence: String(confidence) })} value={t('UI_RISK_VAR_WAITING', { min: String(minMonths) })}
                hint={t('UI_RISK_VAR_WAITING_HINT', { months: String(risk.months), min: String(minMonths), from: formatMonth(`${varFrom}-01`), worstPct: String(risk.worstPct), worst: formatMoney(risk.worstAmount) })} />}
        </div>
        {items.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : <StressTable rows={stressTableRows} />}

        {items.length > 0 && (
          <>
            <h3 className="mb-1 mt-8 text-base font-semibold text-ink">{t('UI_RISK_MC')}</h3>
            <p className="mb-4 text-sm text-muted">
              {t('UI_RISK_MC_NOTE', { simulations: String(mc.simulations), months: String(mcMonths), correlation: String(mcCorrelation), recovery: String(recoveryPct) })}
            </p>
            <Plain code="UI_RISK_PLAIN_MC" values={{ simulations: mc.simulations.toLocaleString('en') }} />
            <Plain code={byScore ? 'UI_RISK_PLAIN_PD_SCORE' : 'UI_RISK_PLAIN_PD_GRADE'} values={pdNoteValues} />
            {pdTimes !== 1 && <p className="mb-4 text-sm font-medium text-ink">{t('UI_RISK_MC_TIMES_NOTE', { times: String(pdTimes) })}</p>}
            <details className="mb-4 rounded-xl border border-line bg-elevated p-4">
              <summary className="cursor-pointer text-sm font-medium text-ink">{t('UI_RISK_MC_GLOSSARY')}</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
                {[
                  [t('UI_RISK_STRESS_RECOVERY'), t('UI_RISK_MC_DESC_RECOVERY')],
                  [t('UI_RISK_MC_CORRELATION'), t('UI_RISK_MC_DESC_CORRELATION')],
                  [t('UI_RISK_MC_HORIZON'), t('UI_RISK_MC_DESC_HORIZON')],
                  [t('UI_RISK_MC_TIMES'), t('UI_RISK_MC_DESC_TIMES')],
                  [t('UI_RISK_MC_PD'), t('UI_RISK_MC_DESC_PD')],
                  [t('UI_RISK_MC_PD_BASIS'), t('UI_RISK_MC_DESC_PD_BASIS')],
                  [t('UI_RISK_MC_SIMULATIONS'), t('UI_RISK_MC_DESC_SIMULATIONS')],
                  [t('UI_RISK_CONFIDENCE'), t('UI_RISK_MC_DESC_CONFIDENCE')],
                  [t('UI_RISK_MC_EL'), t('UI_RISK_MC_DESC_EL')],
                  [t('UI_RISK_MC_VAR', { confidence: String(confidence) }), t('UI_RISK_MC_DESC_VAR')],
                  [t('UI_RISK_MC_ES', { confidence: String(confidence) }), t('UI_RISK_MC_DESC_ES')],
                  [t('UI_RISK_MC_CONTRIBUTION'), t('UI_RISK_MC_DESC_CONTRIBUTION')],
                ].map(([label, text]) => (
                  <div key={label} className="contents">
                    <dt className="text-sm font-medium text-ink">{label}</dt>
                    <dd className="text-sm text-body">{text}</dd>
                  </div>
                ))}
              </dl>
            </details>
            <div className="mb-4 grid gap-5 sm:grid-cols-3">
              <StatCard label={t('UI_RISK_MC_EL')} value={formatMoney(mc.expectedLoss)} hint={t('UI_RISK_MC_EL_HINT')} />
              <StatCard label={t('UI_RISK_MC_VAR', { confidence: String(confidence) })} value={formatMoney(mc.varAmount)}
                hint={t('UI_RISK_MC_VAR_HINT', { confidence: String(confidence), equityPct: String(share(mc.varAmount, equity)) })} />
              <StatCard label={t('UI_RISK_MC_ES', { confidence: String(confidence) })} value={formatMoney(mc.shortfall)}
                hint={t('UI_RISK_MC_ES_HINT', { confidence: String(confidence) })} />
            </div>
            <GradesTable rows={grades} months={mcMonths} />
            <p className="mt-2 text-sm text-muted">{t('UI_RISK_MC_FROZEN_NOTE')}</p>

            <h3 className="mb-1 mt-8 text-base font-semibold text-ink">{t('UI_RISK_MC_BY_BORROWER')}</h3>
            <p className="mb-4 text-sm text-muted">
              {t('UI_RISK_MC_BY_BORROWER_NOTE', { tail: String(Math.round((100 - confidence) * 10) / 10), es: formatMoney(mc.shortfall) })}
            </p>
            <Plain code="UI_RISK_PLAIN_MC_BORROWER" />
            <McBorrowersTable rows={mcRows} months={mcMonths} />
            <p className="mt-2 text-sm font-medium text-ink">
              {t('UI_RISK_MC_TOTALS', {
                expected: formatMoney(byBorrower.reduce((sum, row) => sum + row.expected, ZERO)),
                contribution: formatMoney(byBorrower.reduce((sum, row) => sum + row.shortfall, ZERO)),
              })}
            </p>
          </>
        )}
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_AGING')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_AGING_NOTE')}</p>
        <Plain code="UI_RISK_PLAIN_AGING" />
        <AgingChart buckets={aging(loans)} total={total} />
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_COLLECTION')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_COLLECTION_NOTE', { from: formatMonth(`${varFrom}-01`), grace: String(graceDays) })}</p>
        <Plain code="UI_RISK_PLAIN_COLLECTION" />
        {collection.normal.length === 0 && collection.extended.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : (
          <>
            <div className="mb-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard label={t('UI_RISK_COLLECTION_ON_TIME')} value={pct2(share(collection.onTime, collection.due))}
                hint={t('UI_RISK_COLLECTION_HINT', { paid: formatMoney(collection.onTime), due: formatMoney(collection.due) })} />
              <StatCard label={t('UI_RISK_COL_COLLECTED_PCT')} value={pct2(share(collection.collected, collection.due))}
                hint={t('UI_RISK_COLLECTION_HINT', { paid: formatMoney(collection.collected), due: formatMoney(collection.due) })} />
            </div>
            {[{ rows: collection.normal, note: '' }, { rows: collection.extended, note: t('UI_RISK_COLLECTION_EXTENDED') }]
              .filter(part => part.rows.length > 0)
              .map(part => (
                <div key={part.note || 'normal'} className="mb-4">
                  {part.note && <p className="mb-2 text-sm font-medium text-ink">{part.note}</p>}
                  <CollectionTable rows={collectionRows(part.rows)} viewKey={part.note ? 'risk:collection-extended' : 'risk:collection'} />
                </div>
              ))}
          </>
        )}
      </section>

      <section className={SECTION}>
        <h2 className="mb-1 text-lg font-semibold text-ink">{t('UI_RISK_LADDER')}</h2>
        <p className="mb-3 text-sm text-muted">{t('UI_RISK_LADDER_NOTE')}</p>
        <Plain code="UI_RISK_PLAIN_LADDER" />
        <div className="mb-5">
          <MonthPicker months={scheduleMonths.map(m => `${m}-01`)} value={from && start !== thisMonth ? start : ''}
            label="UI_RISK_LADDER_FROM" param="from" noneLabel="UI_THIS_MONTH" />
        </div>
        {ladder.length === 0 ? <p className="text-muted">{t('UI_NO_RECORDS_YET')}</p> : (
          <>
            <LadderChart months={ladder} firstLabel={firstLabel} />
            <div className="mt-6"><LadderTable rows={ladderRows} /></div>
          </>
        )}
      </section>
    </>
  )
}
