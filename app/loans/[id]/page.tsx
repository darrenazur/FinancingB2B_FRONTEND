import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ReactNode } from 'react'
import ConfirmAction from '../../../components/actions/ConfirmAction'
import RefreshButton from '../../../components/actions/RefreshButton'
import AddPaymentButton from '../../../components/loans/AddPaymentButton'
import LoanNoteButton from '../../../components/loans/LoanNoteButton'
import ExtendButton from '../../../components/loans/ExtendButton'
import PayoffButton from '../../../components/loans/PayoffButton'
import { daysLate, isOverdue, loanStatusLabel, loanStatusTone } from '../../../components/loans/loanStatus'
import { CLOSE_LOAN_MESSAGE } from '../../../components/loans/messages'
import PageHeader from '../../../components/PageHeader'
import StatCard from '../../../components/StatCard'
import StatusBadge from '../../../components/StatusBadge'
import AuditCell from '../../../components/table/AuditCell'
import CoMakersSection from '../../../components/loans/CoMakersSection'
import { getCoMakerRequired, getExtensions, getInstallments, getLoan, getLoanCoMakers, getLoanPurposes, getPaymentMethods, getPayments, getPayoffFeeSetting, getPayoffs, getPenalties, getWriteOffs, Installment } from '../../../lib/api/financing'
import { getCurrentUser } from '../../../lib/api/session'
import { formatDate, formatMoney, manilaToday, sumMoney, toAmount } from '../../../lib/format'
import { can } from '../../../lib/permissions'
import { closeLoan, processLoanOverdue, reversePayment, undoExtension, undoPayoff, undoWriteOff, waivePenalty, writeOffLoan } from '../actions'
import { t } from '../../../lib/captions/t'

const TONE: Record<string, 'good' | 'neutral' | 'bad'> = {
  SETTLED: 'good',
  PAID: 'good',
  OVERDUE: 'bad',
  UNPAID: 'bad',
  'WRITTEN OFF': 'bad',
}
// Each table scrolls inside its own box, so a long payment list doesn't push the late fees far down the page.
const TABLE_HEAD = 'sticky top-0 z-10 bg-surface shadow-[0_1px_0_var(--border)]'
const CLOSED_INSTALLMENTS = ['SETTLED', 'CANCELLED', 'WRITTEN OFF']
const HEADER_CELL = 'px-5 py-4 font-medium'
const CELL = 'px-5 py-5'
const MONEY_CELL = `${CELL} text-right tabular-nums`
const SECONDARY_BUTTON = 'rounded-xl border border-[var(--border)] bg-surface px-6 py-3 text-base font-medium text-ink hover:bg-elevated'
const OPEN_INSTALLMENTS = ['ACTIVE', 'OVERDUE']

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">{title}</h2>
      <div className="max-h-96 overflow-auto rounded-2xl border border-line bg-surface">{children}</div>
    </section>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="px-5 py-8 text-center text-muted">{text}</p>
}

export default async function LoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d{10}$/.test(id)) notFound()

  const permissions = (await getCurrentUser())?.permissions ?? []
  if (!can(permissions, 'loan.view')) redirect('/dashboard')

  const loan = await getLoan(id)
  if (!loan) notFound()

  const [installments, payments, penalties, methods, writeOffs, purposes, coMakers, coMakerRequired, payoffs, payoffFeeSetting, extensions] = await Promise.all([
    getInstallments(loan.id),
    getPayments(loan.id),
    getPenalties(loan.id),
    getPaymentMethods(),
    getWriteOffs(loan.id),
    getLoanPurposes(),
    getLoanCoMakers(loan.id),
    getCoMakerRequired(),
    getPayoffs(loan.id),
    can(permissions, 'loan.payoff') ? getPayoffFeeSetting() : null,
    getExtensions(loan.id),
  ])

  const isOpen = !loan.closed && !loan.deleted
  const money = (value: string | bigint) => formatMoney(value, loan.currency)
  const owed = installments.filter(item => item.status !== 'CANCELLED')
  const paid = sumMoney(owed.map(item => item.paid))
  const balance = sumMoney(owed.flatMap(item => [item.principal, item.interest])) - paid
  const unpaidFees = penalties.filter(item => item.status === 'UNPAID')
  // Principal, interest and any late fee still unpaid on that installment.
  const totalDue = (item: Installment) => sumMoney([
    item.principal,
    item.interest,
    ...unpaidFees.filter(fee => fee.installmentNo === item.number).map(fee => fee.fee),
  ])
  // What is still owed on one installment: its total due less what was paid on it.
  const remainingDue = (item: Installment) => totalDue(item) - sumMoney([item.paid])
  // What the form fills in when "Pay total due" is checked: what is left on the oldest open installment.
  const nextDue = installments.find(item => !CLOSED_INSTALLMENTS.includes(item.status))
  const dueLeft = nextDue ? remainingDue(nextDue) : BigInt(0)
  const due = nextDue && dueLeft > BigInt(0)
    ? { amount: toAmount(dueLeft), label: t('UI_INSTALLMENT', { dueLeft: money(dueLeft), number: nextDue.number }) }
    : null
  const reversedIds = new Set(payments.map(item => item.reversalOf))
  // A write-off date runs from the release, or the last payment if later, up to today.
  const writtenOff = writeOffs.find(item => !item.undoneDate)
  const canWriteOff = isOpen && can(permissions, 'loan.writeoff')
  // Early pay-off: only one in force, and not on a written-off loan
  const payoff = payoffs.find(item => !item.undoneDate)
  const canPayoff = isOpen && can(permissions, 'loan.payoff')
  // Extension: several can be in force, only the newest can be undone; not with a pay-off or write-off in force
  const extension = extensions.find(item => !item.undoneDate)
  const canExtend = isOpen && can(permissions, 'loan.extend')
  // Added interest is on the original principal: the saved one less a processing fee added to the loan
  const basePrincipal = toAmount(sumMoney([loan.principal]) - (loan.processingFeeAdded ? sumMoney([loan.processingFeeAmt]) : BigInt(0)))
  // Installments past due with something unpaid: what Process overdue would mark on this loan
  const lateInstallments = installments.filter(item => OPEN_INSTALLMENTS.includes(item.status)
    && item.dueDate.slice(0, 10) < manilaToday() && remainingDue(item) > BigInt(0)).length
  const writeOffFrom = [loan.releaseDate, ...payments.map(item => item.date)].map(value => value.slice(0, 10)).sort().at(-1)
  // Loan terms: the saved rates, what the borrower pays in all, and the installments that make it up
  const rate = (value: number) => `${Number(value.toFixed(2))}%`
  const amounts = owed.map(item => sumMoney([item.principal, item.interest]))
  const sameAmount = amounts.length > 0 && amounts.every(value => value === amounts[0])
  const terms: [string, string][] = [
    ['UI_INTEREST_RATE', t('UI_RATE_A_MONTH', { rate: rate(loan.monthlyRate), structure: loan.settlementName })],
    ['UI_EFFECTIVE_INTEREST_RATE', loan.effectiveRate === null ? '—' : t('UI_EFFECTIVE_RATE_VALUE', { month: rate(loan.effectiveRate), year: rate(loan.effectiveRate * 12) })],
    ...(loan.processingFeeType ? [['UI_PROCESSING_FEE', [
      loan.processingFeeType === 'PCT'
        ? t('UI_FEE_VALUE_PCT', { fee: money(loan.processingFeeAmt), pct: rate(Number(loan.processingFeeValue)) })
        : money(loan.processingFeeAmt),
      loan.processingFeeAdded
        ? t('UI_FEE_WORKING_ADDED', { fee: money(loan.processingFeeAmt), net: money(sumMoney([loan.principal]) - sumMoney([loan.processingFeeAmt])), principal: money(loan.principal) })
      : loan.processingFeeDeducted
        ? t('UI_FEE_WORKING', { fee: money(loan.processingFeeAmt), net: money(sumMoney([loan.principal]) - sumMoney([loan.processingFeeAmt])), principal: money(loan.principal) })
        : t('UI_FEE_PAID_SEPARATELY'),
    ].join(' · ')] as [string, string]] : []),
    ['UI_TOTAL_TO_PAY', t('UI_TOTAL_TO_PAY_VALUE', { total: money(sumMoney([loan.principal, loan.interest])), principal: money(loan.principal), interest: money(loan.interest) })],
    ['UI_INSTALLMENTS', sameAmount
      ? t('UI_INSTALLMENTS_OF', { count: amounts.length, term: loan.term, amount: money(amounts[0]) })
      : t('UI_INSTALLMENTS_COUNT', { count: amounts.length, term: loan.term })],
  ]
  const methodName = (methodId: number) => methods.find(item => item.id === methodId)?.label ?? t('UI_METHOD', { methodId })
  const paymentNo = (paymentId: number) => payments.find(item => item.id === paymentId)?.paymentNo

  return (
    <>
      <Link href="/loans" className="mb-4 inline-block text-base font-medium text-accent-strong hover:underline">
        {t('UI_LOANS_2')}
      </Link>
      <PageHeader
        title={t('UI_LOAN', { loanNo: loan.loanNo })}
        description={t('UI_MONTHS_AT_A_MONTH_MATURES', { partnerName: loan.partnerName, term: loan.term, durationMonths: loan.durationMonths, monthlyRate: loan.monthlyRate, settlementName: loan.settlementName, maturityDate: formatDate(loan.maturityDate) })}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <StatusBadge label={loanStatusLabel(loan)} tone={loanStatusTone(loan)} />
        {isOverdue(loan) && <span className="text-base text-muted">{t('UI_DAYS_LATE', { days: daysLate(loan) })}</span>}
      </div>
      <p className="mb-6 text-base text-body">
        {t('UI_RELEASED_ON', { date: formatDate(loan.releaseDate) })}
        {loan.backdateReason && <span className="ml-2 text-muted">{t('UI_BACKDATED_REASON', { reason: loan.backdateReason })}</span>}
      </p>
      <p className="mb-2 text-base text-body">
        {t('UI_PURPOSE_OF_LOAN')}{': '}{loan.loanPurposeName || t('UI_NOT_SET')}
      </p>
      <p className="mb-2 text-base text-body">
        {t('UI_PROMISSORY_NOTE')}{': '}{loan.hasPromissoryNote ? t('UI_YES') : t('UI_NONE_ON_FILE')}
        {loan.promissoryNoteFile && (
          <a href={`/files/loan-note/${loan.id}`} target="_blank" rel="noreferrer" className="ml-3 font-medium text-accent-strong hover:underline">
            {t('UI_VIEW')}
          </a>
        )}
      </p>
      {loan.remarks && <p className="mb-6 whitespace-pre-line text-base text-muted">{loan.remarks}</p>}

      <div className="mb-8 flex flex-wrap gap-3">
        {isOpen && can(permissions, 'payment.add') && <AddPaymentButton loanId={loan.id} loanNo={loan.loanNo} methods={methods} due={due} loanDate={loan.releaseDate.slice(0, 10)} canBackdate={can(permissions, 'payment.backdate')} />}
        <RefreshButton />
        {!loan.deleted && can(permissions, 'loan.note') && <LoanNoteButton loan={loan} purposes={purposes} className={SECONDARY_BUTTON} />}
        {isOpen && can(permissions, 'loan.close') && (
          <ConfirmAction
            label={t('UI_CLOSE')}
            title={t('UI_CLOSE_LOAN', { loanNo: loan.loanNo })}
            message={t(CLOSE_LOAN_MESSAGE)}
            action={closeLoan.bind(null, loan.id)}
            lock={{ type: 'LOAN', id: loan.id }}
            triggerClass={SECONDARY_BUTTON}
          />
        )}
        {isOpen && can(permissions, 'overdue.process') && lateInstallments > 0 && (
          <ConfirmAction
            label={t('UI_PROCESS_OVERDUE')}
            title={t('UI_PROCESS_OVERDUE_LOAN', { loanNo: loan.loanNo })}
            message={t('UI_PROCESS_OVERDUE_LOAN_MESSAGE', { count: lateInstallments })}
            action={processLoanOverdue.bind(null, loan.id)}
            lock={{ type: 'LOAN', id: loan.id }}
            triggerClass={SECONDARY_BUTTON}
          />
        )}
        {canWriteOff && !writtenOff && installments.some(item => OPEN_INSTALLMENTS.includes(item.status)) && (
          <ConfirmAction
            label={t('UI_WRITE_OFF')}
            title={t('UI_WRITE_OFF_LOAN', { loanNo: loan.loanNo })}
            message={t('UI_WRITE_OFF_MESSAGE')}
            dateLabel={t('UI_WRITE_OFF_DATE')}
            dateMin={writeOffFrom}
            dateMax={manilaToday()}
            reasonLabel={t('UI_REASON')}
            action={writeOffLoan.bind(null, loan.id)}
            lock={{ type: 'LOAN', id: loan.id }}
            triggerClass={SECONDARY_BUTTON}
          />
        )}
        {canWriteOff && writtenOff && (
          <ConfirmAction
            label={t('UI_UNDO_WRITE_OFF')}
            title={t('UI_UNDO_WRITE_OFF_LOAN', { loanNo: loan.loanNo })}
            message={t('UI_UNDO_WRITE_OFF_MESSAGE')}
            reasonLabel={t('UI_REASON')}
            action={undoWriteOff.bind(null, loan.id)}
            lock={{ type: 'LOAN', id: loan.id }}
            triggerClass={SECONDARY_BUTTON}
          />
        )}
        {canPayoff && !payoff && !writtenOff && balance > BigInt(0) && (
          <PayoffButton
            loanId={loan.id}
            loanNo={loan.loanNo}
            currency={loan.currency}
            installments={installments}
            lateFees={toAmount(sumMoney(unpaidFees.map(item => item.fee)))}
            feeSetting={payoffFeeSetting}
            className={SECONDARY_BUTTON}
          />
        )}
        {canPayoff && payoff && (
          <ConfirmAction
            label={t('UI_UNDO_PAY_OFF')}
            title={t('UI_UNDO_PAY_OFF_LOAN', { loanNo: loan.loanNo })}
            message={t('UI_UNDO_PAY_OFF_MESSAGE')}
            reasonLabel={t('UI_REASON')}
            action={undoPayoff.bind(null, loan.id)}
            lock={{ type: 'LOAN', id: loan.id }}
            triggerClass={SECONDARY_BUTTON}
          />
        )}
        {canExtend && !payoff && !writtenOff && balance > BigInt(0) && (
          <ExtendButton
            loanId={loan.id}
            loanNo={loan.loanNo}
            currency={loan.currency}
            installments={installments}
            basePrincipal={basePrincipal}
            monthlyRate={loan.monthlyRate}
            className={SECONDARY_BUTTON}
          />
        )}
        {canExtend && extension && !payoff && !writtenOff && (
          <ConfirmAction
            label={t('UI_UNDO_EXTEND')}
            title={t('UI_UNDO_EXTEND_LOAN', { loanNo: loan.loanNo })}
            message={t('UI_UNDO_EXTEND_MESSAGE')}
            reasonLabel={t('UI_REASON')}
            action={undoExtension.bind(null, loan.id)}
            lock={{ type: 'LOAN', id: loan.id }}
            triggerClass={SECONDARY_BUTTON}
          />
        )}
      </div>

      {writtenOff && (
        <p role="status" className="mb-8 rounded-2xl border border-bad-line bg-bad-soft px-5 py-4 text-base text-bad">
          {t('UI_WRITTEN_OFF_BANNER', { date: formatDate(writtenOff.date), reason: writtenOff.reason })}
        </p>
      )}

      {payoff && (
        <p role="status" className="mb-8 rounded-2xl border border-line bg-elevated px-5 py-4 text-base text-body">
          {t(payoff.interestInstallments === 0 ? 'UI_PAYOFF_BANNER_NONE' : 'UI_PAYOFF_BANNER', { date: formatDate(payoff.date), number: payoff.interestInstallments, interest: money(payoff.interestCancelled), reason: payoff.reason })}
        </p>
      )}

      {extension && (
        <p role="status" className="mb-8 rounded-2xl border border-line bg-elevated px-5 py-4 text-base text-body">
          {t('UI_EXTEND_BANNER', { date: formatDate(extension.date), months: extension.months, interest: money(extension.interestAdded), maturity: formatDate(extension.newMaturity), reason: extension.reason })}
        </p>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t('UI_PRINCIPAL')} value={money(loan.principal)} />
        <StatCard label={t('UI_INTEREST')} value={money(loan.interest)} />
        <StatCard label={t('UI_PAID')} value={money(paid)} hint={t('UI_PRINCIPAL_AND_INTEREST')} />
        <StatCard
          label={t('UI_BALANCE')}
          value={money(balance)}
          hint={unpaidFees.length > 0 ? t('UI_PLUS_IN_LATE_FEES', { value: money(sumMoney(unpaidFees.map(item => item.fee))) }) : undefined}
        />
      </div>

      <section className="mt-10">
        <h2 className="mb-4 text-xl font-semibold tracking-tight text-ink">{t('UI_LOAN_TERMS')}</h2>
        <div className="rounded-2xl border border-line bg-surface p-6">
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-[max-content_1fr]">
            {terms.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-base text-muted">{t(label)}</dt>
                <dd className="text-base font-medium text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          {loan.settlementName === 'FIXED' && <p className="mt-5 text-sm text-muted">{t('UI_EFFECTIVE_RATE_NOTE')}</p>}
        </div>
      </section>

      <CoMakersSection loanId={loan.id} loanNo={loan.loanNo} coMakers={coMakers} required={coMakerRequired} canEdit={isOpen && can(permissions, 'loan.note')} />

      <Section title={t('UI_INSTALLMENTS')}>
        {installments.length === 0 ? <Empty text={t('UI_NO_INSTALLMENTS')} /> : (
          <table className="w-full min-w-[860px] text-left">
            <thead className={TABLE_HEAD}>
              <tr className="text-sm text-muted">
                <th className={HEADER_CELL}>{t('UI_NO')}</th>
                <th className={HEADER_CELL}>{t('UI_DUE')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_PRINCIPAL')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_INTEREST')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_TOTAL_DUE')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_PAID')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_REMAINING_DUE')}</th>
                <th className={HEADER_CELL}>{t('UI_STATUS')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-base text-body">
              {installments.map(item => (
                <tr key={item.id}>
                  <td className={`${CELL} font-medium text-ink`}>{item.number}</td>
                  <td className={`${CELL} whitespace-nowrap`}>{formatDate(item.dueDate)}</td>
                  <td className={MONEY_CELL}>{money(item.principal)}</td>
                  <td className={MONEY_CELL}>{money(item.interest)}</td>
                  <td className={`${MONEY_CELL} font-medium text-ink`}>{money(totalDue(item))}</td>
                  <td className={MONEY_CELL}>{money(item.paid)}</td>
                  <td className={`${MONEY_CELL} font-medium text-ink`}>
                    {item.status === 'CANCELLED' || item.status === 'WRITTEN OFF' ? '—' : money(remainingDue(item))}
                  </td>
                  <td className={CELL}><StatusBadge label={item.status} tone={TONE[item.status] ?? 'neutral'} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title={t('UI_PAYMENTS')}>
        {payments.length === 0 ? <Empty text={t('UI_NO_PAYMENTS_YET')} /> : (
          <table className="w-full min-w-[1240px] text-left">
            <thead className={TABLE_HEAD}>
              <tr className="text-sm text-muted">
                <th className={HEADER_CELL}>{t('UI_PAYMENT')}</th>
                <th className={HEADER_CELL}>{t('UI_DATE')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_AMOUNT')}</th>
                <th className={HEADER_CELL}>{t('UI_METHOD_2')}</th>
                <th className={HEADER_CELL}>{t('UI_REFERENCE')}</th>
                <th className={HEADER_CELL}>{t('UI_CREATED')}</th>
                <th className={HEADER_CELL}>{t('UI_UPDATED')}</th>
                <th className={HEADER_CELL}><span className="sr-only">{t('UI_ACTIONS')}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-base text-body">
              {payments.map(item => (
                <tr key={item.id}>
                  <td className={CELL}>
                    <p className="font-medium text-ink">{t('UI_PAYMENT')}{' '}{item.paymentNo}</p>
                    {item.reversalOf && <p className="text-sm text-muted">{t('UI_REVERSAL_OF')}{' '}{paymentNo(item.reversalOf)}: {item.reversalReason}</p>}
                    {reversedIds.has(item.id) && <p className="text-sm text-muted">{t('UI_REVERSED')}</p>}
                  </td>
                  <td className={CELL}>
                    <p className="whitespace-nowrap">{formatDate(item.date)}</p>
                    {item.backdateReason && <p className="text-sm text-muted">{t('UI_BACKDATED_REASON', { reason: item.backdateReason })}</p>}
                  </td>
                  <td className={MONEY_CELL}>{money(item.amount)}</td>
                  <td className={CELL}>{methodName(item.methodId)}</td>
                  <td className={CELL}>
                    <p>{item.referenceNo}</p>
                    {item.hasProof && (
                      <a href={`/files/proof/${item.id}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent-strong hover:underline">
                        {t('UI_VIEW_PROOF')}
                      </a>
                    )}
                  </td>
                  <td className={CELL}><AuditCell date={item.createdAt} by={item.createdBy} /></td>
                  <td className={CELL}><AuditCell date={item.updatedAt} by={item.updatedBy} /></td>
                  <td className={`${CELL} text-right`}>
                    {isOpen && can(permissions, 'payment.reverse') && !item.reversalOf && !reversedIds.has(item.id) && (
                      <ConfirmAction
                        label={t('UI_REVERSE')}
                        title={t('UI_REVERSE_PAYMENT', { paymentNo: item.paymentNo })}
                        message={t('UI_A_NEGATIVE_PAYMENT_IS_RECORDED_AND_THE_AMOUNTS_GO_BACK')}
                        reasonLabel={t('UI_REASON')}
                        action={reversePayment.bind(null, loan.id, item.id)}
                        lock={{ type: 'LOAN', id: loan.id }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {writeOffs.length > 0 && (
        <Section title={t('UI_WRITE_OFFS')}>
          <table className="w-full min-w-[1060px] text-left">
            <thead className={TABLE_HEAD}>
              <tr className="text-sm text-muted">
                <th className={HEADER_CELL}>{t('UI_WRITE_OFF_DATE')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_INSTALLMENTS')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_PRINCIPAL_WRITTEN_OFF')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_INTEREST_WRITTEN_OFF')}</th>
                <th className={HEADER_CELL}>{t('UI_REASON')}</th>
                <th className={HEADER_CELL}>{t('UI_STATUS')}</th>
                <th className={HEADER_CELL}>{t('UI_CREATED')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-base text-body">
              {writeOffs.map(item => (
                <tr key={item.id}>
                  <td className={`${CELL} whitespace-nowrap font-medium text-ink`}>{formatDate(item.date)}</td>
                  <td className={MONEY_CELL}>{item.installments}</td>
                  <td className={MONEY_CELL}>{money(item.principal)}</td>
                  <td className={MONEY_CELL}>{money(item.interest)}</td>
                  <td className={CELL}>{item.reason}</td>
                  <td className={CELL}>
                    {item.undoneDate ? (
                      <>
                        <p className="whitespace-nowrap">{t('UI_UNDONE_ON', { date: formatDate(item.undoneDate) })}</p>
                        <p className="text-sm text-muted">{item.undoReason}</p>
                      </>
                    ) : <StatusBadge label={t('UI_IN_FORCE')} tone="bad" />}
                  </td>
                  <td className={CELL}><AuditCell date={item.createdAt} by={item.createdBy} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {payoffs.length > 0 && (
        <Section title={t('UI_PAYOFFS')}>
          <table className="w-full min-w-[1060px] text-left">
            <thead className={TABLE_HEAD}>
              <tr className="text-sm text-muted">
                <th className={HEADER_CELL}>{t('UI_PAYOFF_DATE')}</th>
                <th className={HEADER_CELL}>{t('UI_PAYOFF_KEEP')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_INTEREST_CANCELLED')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_PRETERM_FEE')}</th>
                <th className={HEADER_CELL}>{t('UI_REASON')}</th>
                <th className={HEADER_CELL}>{t('UI_STATUS')}</th>
                <th className={HEADER_CELL}>{t('UI_CREATED')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-base text-body">
              {payoffs.map(item => (
                <tr key={item.id}>
                  <td className={`${CELL} whitespace-nowrap font-medium text-ink`}>{formatDate(item.date)}</td>
                  <td className={CELL}>{item.interestInstallments === 0 ? t('UI_PAYOFF_KEPT_NONE') : t('UI_PAYOFF_KEPT_VALUE', { number: item.interestInstallments })}</td>
                  <td className={MONEY_CELL}>{money(item.interestCancelled)}</td>
                  <td className={MONEY_CELL}>
                    <p>{money(item.fee)}</p>
                    {item.feeType === 'PCT' && <p className="text-sm text-muted">{rate(Number(item.feeValue))}</p>}
                  </td>
                  <td className={CELL}>{item.reason}</td>
                  <td className={CELL}>
                    {item.undoneDate ? (
                      <>
                        <p className="whitespace-nowrap">{t('UI_UNDONE_ON', { date: formatDate(item.undoneDate) })}</p>
                        <p className="text-sm text-muted">{item.undoReason}</p>
                      </>
                    ) : <StatusBadge label={t('UI_IN_FORCE')} tone="neutral" />}
                  </td>
                  <td className={CELL}><AuditCell date={item.createdAt} by={item.createdBy} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {extensions.length > 0 && (
        <Section title={t('UI_EXTENSIONS')}>
          <table className="w-full min-w-[1060px] text-left">
            <thead className={TABLE_HEAD}>
              <tr className="text-sm text-muted">
                <th className={HEADER_CELL}>{t('UI_EXTEND_DATE')}</th>
                <th className={HEADER_CELL}>{t('UI_EXTEND_MONTHS')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_EXTEND_INTEREST_ADDED')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_EXTEND_PRINCIPAL_MOVED')}</th>
                <th className={HEADER_CELL}>{t('UI_EXTEND_NEW_MATURITY')}</th>
                <th className={HEADER_CELL}>{t('UI_REASON')}</th>
                <th className={HEADER_CELL}>{t('UI_STATUS')}</th>
                <th className={HEADER_CELL}>{t('UI_CREATED')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-base text-body">
              {extensions.map(item => (
                <tr key={item.id}>
                  <td className={`${CELL} whitespace-nowrap font-medium text-ink`}>{formatDate(item.date)}</td>
                  <td className={CELL}>{t('UI_EXTEND_MONTHS_VALUE', { months: item.months })}</td>
                  <td className={MONEY_CELL}>
                    <p>{money(item.interestAdded)}</p>
                    <p className="text-sm text-muted">{t('UI_EXTEND_INTEREST_WORKING', { principal: money(item.base), rate: rate(Number(item.rate)), months: item.months })}</p>
                  </td>
                  <td className={MONEY_CELL}>{money(item.principalMoved)}</td>
                  <td className={`${CELL} whitespace-nowrap`}>{formatDate(item.newMaturity)}</td>
                  <td className={CELL}>{item.reason}</td>
                  <td className={CELL}>
                    {item.undoneDate ? (
                      <>
                        <p className="whitespace-nowrap">{t('UI_UNDONE_ON', { date: formatDate(item.undoneDate) })}</p>
                        <p className="text-sm text-muted">{item.undoReason}</p>
                      </>
                    ) : <StatusBadge label={t('UI_IN_FORCE')} tone="neutral" />}
                  </td>
                  <td className={CELL}><AuditCell date={item.createdAt} by={item.createdBy} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title={t('UI_LATE_FEES')}>
        {penalties.length === 0 ? <Empty text={t('UI_NO_LATE_FEES')} /> : (
          <table className="w-full min-w-[1060px] text-left">
            <thead className={TABLE_HEAD}>
              <tr className="text-sm text-muted">
                <th className={HEADER_CELL}>{t('UI_INSTALLMENT_2')}</th>
                <th className={`${HEADER_CELL} text-right`}>{t('UI_FEE')}</th>
                <th className={HEADER_CELL}>{t('UI_STATUS')}</th>
                <th className={HEADER_CELL}>{t('UI_REASON')}</th>
                <th className={HEADER_CELL}>{t('UI_CREATED')}</th>
                <th className={HEADER_CELL}>{t('UI_UPDATED')}</th>
                <th className={HEADER_CELL}><span className="sr-only">{t('UI_ACTIONS')}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-base text-body">
              {penalties.map(item => (
                <tr key={item.id}>
                  <td className={`${CELL} font-medium text-ink`}>{item.installmentNo}</td>
                  <td className={MONEY_CELL}>{money(item.fee)}</td>
                  <td className={CELL}><StatusBadge label={item.status} tone={TONE[item.status] ?? 'neutral'} /></td>
                  <td className={CELL}>{item.waiveReason}</td>
                  <td className={CELL}><AuditCell date={item.createdAt} by={item.createdBy} /></td>
                  <td className={CELL}><AuditCell date={item.updatedAt} by={item.updatedBy} /></td>
                  <td className={`${CELL} text-right`}>
                    {isOpen && can(permissions, 'penalty.waive') && item.status === 'UNPAID' && (
                      <ConfirmAction
                        label={t('UI_WAIVE')}
                        title={t('UI_WAIVE_THE_LATE_FEE_ON_INSTALLMENT', { installmentNo: item.installmentNo })}
                        message={t('UI_THE_FEE_STOPS_COUNTING_TOWARD_WHAT_THE_BORROWER_OWES_THE')}
                        reasonLabel={t('UI_REASON')}
                        action={waivePenalty.bind(null, loan.id, item.id)}
                        lock={{ type: 'LOAN', id: loan.id }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
    </>
  )
}
