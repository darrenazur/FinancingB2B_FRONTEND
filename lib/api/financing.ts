import 'server-only'
import { Audit, AuditRow, readAudit } from '../audit'
import { getAllPages, getList, getRecord } from './client'
import { t } from '../captions/t'

const isFileKey = (path: string | null | undefined) => /^(partners|payments|loans)\/[0-9a-f-]{36}$/.test(path ?? '')

// id is the database key for API calls and stays off the screen. People see the number from NORANGE.
export interface Partner extends Audit {
  id: number
  partnerNo: string
  name: string
  email: string
  contactNo: string
  status: string
  hasIdNumber: boolean
  files: { id1: boolean; id2: boolean; selfie: boolean }
  assignedUserId: number | null
  deleted: boolean
}

export interface PartnerDetails {
  id: number
  firstName: string
  middleName: string
  lastName: string
  birthDate: string
  address: string
  countryId: string
  provinceId: string
  cityId: string
  zipCodeId: string
  contactNo: string
  email: string
  telephoneNo: string
  idType1: string
  idImgPath1: string
  idType2: string
  idImgPath2: string
  selfiePath: string
  recommendedBy: string
  remarks: string
  // The type is what is saved (Vendor); the source follows from it (Business). '' = not set
  incomeSourceId: string
  incomeSourceTypeId: string
}

// One row of Configuration > Partner Fields. code is what the API and the SPs use, like EMAIL or CB_ID.
export interface PartnerFieldRule {
  code: string
  section: 'PARTNER' | 'COBORROWER'
  label: string
  required: boolean
}

export interface Loan extends Audit {
  id: number
  loanNo: string
  partnerId: number
  partnerName: string
  principal: string
  interest: string
  currency: string
  monthlyRate: number
  // Saved with the loan: the monthly rate on the balance still owed that gives the same payments. null on old loans
  effectiveRate: number | null
  term: string
  termTypeId: number
  durationMonths: number
  tenureId: number
  settlementName: string
  settlementId: number
  releaseDate: string
  backdateReason: string
  maturityDate: string
  closed: boolean
  deleted: boolean
  // The partner's agent: loans follow the partner they belong to
  assignedUserId: number | null
  remarks: string
  hasPromissoryNote: boolean
  // The stored file's key, so the form can keep it; the file itself is only served through its loan
  promissoryNoteFile: string
  // Paid on principal and interest, net of reversals (the loan page's "Paid")
  paid: string
  // Oldest installment past due and still open; null = not overdue
  overdueSince: string | null
  loanPurposeId: number | null
  loanPurposeName: string
  // Processing fee saved with the loan: AMT (pesos) or PCT (% of the principal); null = no fee
  processingFeeType: 'AMT' | 'PCT' | null
  processingFeeValue: string
  processingFeeAmt: string
  processingFeeDeducted: boolean
  // Added to the loan: the principal includes the fee (the client got principal - fee)
  processingFeeAdded: boolean
}

export interface Installment {
  id: number
  number: number
  principal: string
  interest: string
  paid: string
  dueDate: string
  status: string
}

export interface Payment extends Audit {
  id: number
  paymentNo: string
  amount: string
  date: string
  methodId: number
  referenceNo: string
  hasProof: boolean
  reversalOf: number | null
  reversalReason: string
  backdateReason: string
}

export interface Penalty extends Audit {
  id: number
  installmentNo: number
  fee: string
  status: string
  waiveReason: string
}

export interface WriteOff extends Audit {
  id: number
  date: string
  reason: string
  undoneDate: string | null
  undoReason: string
  installments: number
  principal: string
  interest: string
}

export interface Payoff extends Audit {
  id: number
  date: string
  interestInstallments: number
  installmentsCancelled: number
  interestCancelled: string
  feeType: 'AMT' | 'PCT' | null
  feeValue: string
  fee: string
  reason: string
  undoneDate: string | null
  undoReason: string
}

export interface Extension extends Audit {
  id: number
  date: string
  months: number
  // Added interest a month, % of the original principal (base)
  rate: string
  base: string
  interestAdded: string
  principalMoved: string
  previousMaturity: string
  newMaturity: string
  reason: string
  undoneDate: string | null
  undoReason: string
}

export interface Option {
  id: number
  label: string
}

// An item of a Configuration-tables list. A deleted one is offered only to the record that already has it.
export interface ListOption extends Option {
  deleted: boolean
}

// A source of income type, with the source it belongs to (Vendor under Business)
export interface IncomeTypeOption extends ListOption {
  sourceId: number
}

export interface LoanLookups {
  currencies: string[]
  terms: Option[]
  tenures: Option[]
  settlements: Option[]
  purposes: ListOption[]
  // Partner id -> grade, score and suggested max, for the hint beside the partner
  scores: Record<number, ScoreSummary>
  feeSetting: FeeSetting | null
  // Field code -> required for co-makers (the CB_ rows of Partner Fields)
  coMakerRequired: Record<string, boolean>
}

// The fee fixed in Business Settings for every new loan; null = typed on each loan
export interface FeeSetting {
  type: 'AMT' | 'PCT'
  value: string
}

// Credit score, worked out live by PARTNERSCORE_VW. Grade NEW = nothing due yet.
export interface ScoreSummary {
  grade: string
  creditScore: number
  suggestedMax: string
}

// Every count, point and setting behind a score, so the screen can show the working.
export type ScoreRow = Record<string, number | string | null>

export interface ScoreDetails {
  score: ScoreRow
  kpis: Option[]
  // rating null = cleared back to Not rated
  ratings: { kpiId: number; kpiName: string; rating: number | null; remarks: string; ratedBy: string; ratedDt: string }[]
}

export interface PartnerLookups {
  countries: (Option & { code: string })[]
  provinces: (Option & { countryId: number })[]
  cities: (Option & { provinceId: number })[]
  zipCodes: (Option & { cityId: number })[]
  incomeSources: ListOption[]
  incomeTypes: IncomeTypeOption[]
  // Field code -> required, from Partner Fields
  required: Record<string, boolean>
}

interface PartnerAuditRow extends AuditRow {
  PartnerProfileID: number
}

interface PartnerRow {
  PartnerProfileID: number
  PartnerNo: string | null
  FirstName: string | null
  MiddleName: string | null
  LastName: string | null
  BirthDate: string | null
  Address: string | null
  CountryID: number
  ProvinceID: number
  CityID: number
  ZIPCodeID: number
  ContactNo: string | null
  Email: string | null
  TelephoneNo: string | null
  IDType1: string | null
  IDImgPath1: string | null
  IDType2: string | null
  IDImgPath2: string | null
  SelfiePath: string | null
  VerificationStatus: string
  HasIDNumber: number
  AssignedUserID: number | null
  Deleted: boolean
  RecommendedBy?: string | null
  Remarks?: string | null
  IncomeSourceID?: number | null
  IncomeSourceTypeID?: number | null
}

interface FieldRuleRow {
  FieldCd: string
  Section: 'PARTNER' | 'COBORROWER'
  LabelCd: string
  IsRequired: boolean
}

// The rules before Partner Fields existed. Used only if the rules can't be read, so the form never asks for less.
const FALLBACK_REQUIRED: Record<string, boolean> = { EMAIL: true, CONTACTNO: true, ID1: true }

interface LoanRow extends AuditRow {
  FinancingInformationID: number
  LoanNo: string | null
  PartnerProfileID: number
  PartnerName: string
  TotalPrincipalAmt: string
  TotalInterestAmt: string
  CurrencyCd: string
  InterestRate: number
  EffectiveInterestRate?: string | number | null
  TermName: string
  TermTypeID: number
  Duration: number
  TenureDurationID: number
  SettlementName: string
  SettlementStructID: number
  ReleaseDate: string
  BackdateReason: string | null
  MaturityDate: string
  Closed: boolean
  Deleted: boolean
  AssignedUserID: number | null
  Remarks: string | null
  HasPromissoryNote: boolean | null
  PromissoryNotePath: string | null
  TotalPaidAmt: string | null
  OverdueSince: string | null
  LoanPurposeID?: number | null
  LoanPurposeName?: string | null
  ProcessingFeeType?: string | null
  ProcessingFeeValue?: string | null
  ProcessingFeeAmt?: string | null
  ProcessingFeeDeducted?: boolean | null
  ProcessingFeeAdded?: boolean | null
}

interface InstallmentRow {
  SettlementPlanID: number
  InstallmentNo: number
  PrincipalAmt: string
  InterestAmt: string
  PaidAmt: string
  DueDate: string
  StatusName: string
}

interface PaymentRow extends AuditRow {
  ProofPath: string | null
  PaymentTransactionID: number
  PaymentNo: string | null
  AmountPaid: string
  TransactionDt: string
  PaymentMethodID: number
  ReferenceNo: string | null
  ReversalOfPaymentID: number | null
  ReversalReason: string | null
  BackdateReason: string | null
}

interface PenaltyRow extends AuditRow {
  SettlementPenID: number
  InstallmentNo: number
  PenaltyFeeValue: string
  PenaltyStatusName: string
  WaiveReason: string | null
  Deleted: boolean
}

interface WriteOffRow extends AuditRow {
  LoanWriteOffID: number
  WriteOffDate: string
  Reason: string
  UndoneDate: string | null
  UndoReason: string | null
  Installments: number
  PrincipalWrittenOff: string
  InterestWrittenOff: string
}

interface ExtensionRow extends AuditRow {
  LoanExtendID: number
  ExtendDate: string
  Months: number
  InterestRate: string
  InterestBaseAmt: string
  InterestAddedAmt: string
  PrincipalMovedAmt: string
  PreviousMaturityDate: string
  NewMaturityDate: string
  Reason: string
  UndoneDate: string | null
  UndoReason: string | null
}

interface PayoffRow extends AuditRow {
  LoanPayoffID: number
  PayoffDate: string
  InterestInstallments: number
  InstallmentsCancelled: number
  InterestCancelledAmt: string
  PretermFeeType: 'AMT' | 'PCT' | null
  PretermFeeValue: string | null
  PretermFeeAmt: string
  Reason: string
  UndoneDate: string | null
  UndoReason: string | null
}

type LookupRow = Record<string, string | number | boolean | null>

const fullName = (row: PartnerRow) => [row.FirstName, row.MiddleName, row.LastName].filter(Boolean).join(' ')
const live = (rows: LookupRow[]) => rows.filter(row => !row.Deleted)

function toLoan(row: LoanRow): Loan {
  return {
    id: row.FinancingInformationID,
    loanNo: row.LoanNo ?? '',
    partnerId: row.PartnerProfileID,
    partnerName: row.PartnerName,
    principal: row.TotalPrincipalAmt,
    interest: row.TotalInterestAmt,
    currency: row.CurrencyCd.trim(),
    monthlyRate: row.InterestRate,
    effectiveRate: row.EffectiveInterestRate === null || row.EffectiveInterestRate === undefined ? null : Number(row.EffectiveInterestRate),
    term: row.TermName,
    termTypeId: row.TermTypeID,
    durationMonths: row.Duration,
    tenureId: row.TenureDurationID,
    settlementName: row.SettlementName,
    settlementId: row.SettlementStructID,
    releaseDate: row.ReleaseDate,
    backdateReason: row.BackdateReason ?? '',
    maturityDate: row.MaturityDate,
    closed: Boolean(row.Closed),
    deleted: Boolean(row.Deleted),
    assignedUserId: row.AssignedUserID ?? null,
    remarks: row.Remarks ?? '',
    hasPromissoryNote: Boolean(row.HasPromissoryNote),
    promissoryNoteFile: isFileKey(row.PromissoryNotePath) ? row.PromissoryNotePath ?? '' : '',
    loanPurposeId: row.LoanPurposeID ?? null,
    loanPurposeName: row.LoanPurposeName ?? '',
    processingFeeType: row.ProcessingFeeType === 'AMT' || row.ProcessingFeeType === 'PCT' ? row.ProcessingFeeType : null,
    processingFeeValue: row.ProcessingFeeValue ?? '0',
    processingFeeAmt: row.ProcessingFeeAmt ?? '0',
    processingFeeDeducted: Boolean(row.ProcessingFeeDeducted),
    processingFeeAdded: Boolean(row.ProcessingFeeAdded),
    paid: row.TotalPaidAmt ?? '0',
    overdueSince: row.OverdueSince ? row.OverdueSince.slice(0, 10) : null,
    ...readAudit(row),
  }
}

// The list carries only what the table shows. The full record reaches the browser when Edit is opened.
// The audit columns come from the profile view, because the summary view doesn't carry them.
export async function getPartners(): Promise<Partner[]> {
  const [rows, auditRows] = await Promise.all([
    getAllPages<PartnerRow>('/partner-summary-view'),
    getAllPages<PartnerAuditRow>('/partner-profile-view'),
  ])
  const audit = new Map(auditRows.map(row => [row.PartnerProfileID, row]))

  return rows.map(row => ({
    id: row.PartnerProfileID,
    partnerNo: row.PartnerNo ?? '',
    name: fullName(row),
    email: row.Email ?? '',
    contactNo: row.ContactNo ?? '',
    status: row.VerificationStatus,
    hasIdNumber: Boolean(row.HasIDNumber),
    files: { id1: isFileKey(row.IDImgPath1), id2: isFileKey(row.IDImgPath2), selfie: isFileKey(row.SelfiePath) },
    assignedUserId: row.AssignedUserID,
    deleted: Boolean(row.Deleted),
    ...readAudit(audit.get(row.PartnerProfileID) ?? {}),
  }))
}

export async function getPartnerDetails(id: number): Promise<PartnerDetails | null> {
  const row = await getRecord<PartnerRow>(`/partner-details/${id}`)
  if (!row) return null

  return {
    id: row.PartnerProfileID,
    firstName: row.FirstName ?? '',
    middleName: row.MiddleName ?? '',
    lastName: row.LastName ?? '',
    birthDate: row.BirthDate?.slice(0, 10) ?? '',
    address: row.Address ?? '',
    countryId: String(row.CountryID),
    provinceId: String(row.ProvinceID),
    cityId: String(row.CityID),
    zipCodeId: String(row.ZIPCodeID),
    contactNo: row.ContactNo ?? '',
    email: row.Email ?? '',
    telephoneNo: row.TelephoneNo ?? '',
    idType1: row.IDType1 ?? '',
    idImgPath1: row.IDImgPath1 ?? '',
    idType2: row.IDType2 ?? '',
    idImgPath2: row.IDImgPath2 ?? '',
    selfiePath: row.SelfiePath ?? '',
    recommendedBy: row.RecommendedBy ?? '',
    remarks: row.Remarks ?? '',
    incomeSourceId: row.IncomeSourceID ? String(row.IncomeSourceID) : '',
    incomeSourceTypeId: row.IncomeSourceTypeID ? String(row.IncomeSourceTypeID) : '',
  }
}

export async function getPartnerFieldRules(): Promise<PartnerFieldRule[]> {
  const rows = await getList<FieldRuleRow>('/partner-field-rule-view')
  return rows.map(row => ({ code: row.FieldCd, section: row.Section, label: row.LabelCd, required: Boolean(row.IsRequired) }))
}

// One co-maker on a loan. The ID number never leaves the API; hasIdNumber says one is saved.
export interface CoMaker {
  id: number
  loanId: number
  loanNo: string
  firstName: string
  middleName: string
  lastName: string
  birthDate: string
  relationship: string
  contactNo: string
  email: string
  address: string
  idType: string
  idImgPath: string
  hasIdNumber: boolean
}

interface CoMakerRow {
  LoanCoMakerID: number
  FinancingInformationID: number
  LoanNo: string | number
  FirstName: string | null
  MiddleName: string | null
  LastName: string | null
  BirthDate: string | null
  Relationship: string | null
  ContactNo: string | null
  Email: string | null
  Address: string | null
  IDType: string | null
  IDImgPath: string | null
  HasIDNumber: number
}

function toCoMaker(row: CoMakerRow): CoMaker {
  return {
    id: Number(row.LoanCoMakerID),
    loanId: Number(row.FinancingInformationID),
    loanNo: String(row.LoanNo),
    firstName: row.FirstName ?? '',
    middleName: row.MiddleName ?? '',
    lastName: row.LastName ?? '',
    birthDate: row.BirthDate?.slice(0, 10) ?? '',
    relationship: row.Relationship ?? '',
    contactNo: row.ContactNo ?? '',
    email: row.Email ?? '',
    address: row.Address ?? '',
    idType: row.IDType ?? '',
    idImgPath: row.IDImgPath ?? '',
    hasIdNumber: Boolean(row.HasIDNumber),
  }
}

export async function getLoanCoMakers(loanId: number): Promise<CoMaker[]> {
  const rows = await getList<CoMakerRow>(`/loan-comaker-view/${loanId}`)
  return rows.map(toCoMaker)
}

// "Copy from last loan": the co-makers on the partner's newest loan that has any
export async function getLatestCoMakers(partnerId: number): Promise<CoMaker[]> {
  const rows = await getList<CoMakerRow>(`/loan-comaker-latest/${partnerId}`)
  return rows.map(toCoMaker)
}

// The CB_ rows of Partner Fields. None required if the rules can't be read; the SP still checks when saving.
export async function getCoMakerRequired(): Promise<Record<string, boolean>> {
  const rules = await getPartnerFieldRules().catch(() => [])
  return Object.fromEntries(rules.filter(rule => rule.section === 'COBORROWER').map(rule => [rule.code, rule.required]))
}

export async function getLoans(): Promise<Loan[]> {
  const rows = await getAllPages<LoanRow>('/financing-information-view')
  return rows.map(toLoan)
}

export async function getLoan(loanNo: string): Promise<Loan | null> {
  const row = await getRecord<LoanRow>(`/financing-information-get-by-no/${loanNo}`)
  return row && toLoan(row)
}

export async function getInstallments(loanId: number): Promise<Installment[]> {
  const rows = await getList<InstallmentRow>(`/settlement-plan-view/${loanId}`)
  return rows
    .map(row => ({
      id: row.SettlementPlanID,
      number: row.InstallmentNo,
      principal: row.PrincipalAmt,
      interest: row.InterestAmt,
      paid: row.PaidAmt,
      dueDate: row.DueDate,
      status: row.StatusName,
    }))
    .sort((a, b) => a.number - b.number)
}

export async function getPayments(loanId: number): Promise<Payment[]> {
  const rows = await getList<PaymentRow>(`/payment-view/${loanId}`)
  return rows
    .map(row => ({
      id: row.PaymentTransactionID,
      paymentNo: row.PaymentNo ?? '',
      amount: row.AmountPaid,
      date: row.TransactionDt,
      methodId: row.PaymentMethodID,
      referenceNo: row.ReferenceNo ?? '',
      hasProof: isFileKey(row.ProofPath),
      reversalOf: row.ReversalOfPaymentID,
      reversalReason: row.ReversalReason ?? '',
      backdateReason: row.BackdateReason ?? '',
      ...readAudit(row),
    }))
    .sort((a, b) => b.id - a.id)
}

// Newest first. Only the newest can still be in force; older ones were undone.
export async function getWriteOffs(loanId: number): Promise<WriteOff[]> {
  const rows = await getList<WriteOffRow>(`/loan-writeoff-view/${loanId}`)
  return rows
    .map(row => ({
      id: row.LoanWriteOffID,
      date: row.WriteOffDate,
      reason: row.Reason,
      undoneDate: row.UndoneDate,
      undoReason: row.UndoReason ?? '',
      installments: row.Installments,
      principal: row.PrincipalWrittenOff,
      interest: row.InterestWrittenOff,
      ...readAudit(row),
    }))
    .sort((a, b) => b.id - a.id)
}

// Newest first. Only the newest can still be in force; older ones were undone.
export async function getPayoffs(loanId: number): Promise<Payoff[]> {
  const rows = await getList<PayoffRow>(`/loan-payoff-view/${loanId}`)
  return rows
    .map(row => ({
      id: row.LoanPayoffID,
      date: row.PayoffDate,
      interestInstallments: row.InterestInstallments,
      installmentsCancelled: row.InstallmentsCancelled,
      interestCancelled: row.InterestCancelledAmt,
      feeType: row.PretermFeeType,
      feeValue: row.PretermFeeValue ?? '0',
      fee: row.PretermFeeAmt,
      reason: row.Reason,
      undoneDate: row.UndoneDate,
      undoReason: row.UndoReason ?? '',
      ...readAudit(row),
    }))
    .sort((a, b) => b.id - a.id)
}

// Newest first. Several can be in force; only the newest can be undone.
export async function getExtensions(loanId: number): Promise<Extension[]> {
  const rows = await getList<ExtensionRow>(`/loan-extend-view/${loanId}`)
  return rows
    .map(row => ({
      id: row.LoanExtendID,
      date: row.ExtendDate,
      months: row.Months,
      rate: row.InterestRate,
      base: row.InterestBaseAmt,
      interestAdded: row.InterestAddedAmt,
      principalMoved: row.PrincipalMovedAmt,
      previousMaturity: row.PreviousMaturityDate,
      newMaturity: row.NewMaturityDate,
      reason: row.Reason,
      undoneDate: row.UndoneDate,
      undoReason: row.UndoReason ?? '',
      ...readAudit(row),
    }))
    .sort((a, b) => b.id - a.id)
}

// The pre-termination fee fixed in Business Settings; null = typed on each pay-off (the SP still applies the setting)
export async function getPayoffFeeSetting(): Promise<FeeSetting | null> {
  const [row] = await getList<LookupRow>('/loan-payoff-setting-view').catch(() => [])
  if (!row) return null
  if (Number(row.FeePct) > 0) return { type: 'PCT', value: String(row.FeePct) }
  if (Number(row.FeeAmt) > 0) return { type: 'AMT', value: String(row.FeeAmt) }
  return null
}

export async function getPenalties(loanId: number): Promise<Penalty[]> {
  const rows = await getList<PenaltyRow>(`/penalty-view/${loanId}`)
  return rows
    .filter(row => !row.Deleted)
    .map(row => ({
      id: row.SettlementPenID,
      installmentNo: row.InstallmentNo,
      fee: row.PenaltyFeeValue,
      status: row.PenaltyStatusName,
      waiveReason: row.WaiveReason ?? '',
      ...readAudit(row),
    }))
    .sort((a, b) => b.id - a.id)
}

export async function getPaymentMethods(): Promise<Option[]> {
  const rows = await getList<LookupRow>('/payment-method-view')
  return rows.map(row => ({ id: Number(row.PMID), label: String(row.ProviderName) }))
}

export async function getLoanLookups(): Promise<LoanLookups> {
  const [currencies, terms, tenures, settlements, purposes, scores, feeSetting, coMakerRequired] = await Promise.all([
    getList<LookupRow>('/currency-view'),
    getList<LookupRow>('/term-type-view'),
    getList<LookupRow>('/tenure-duration-view'),
    getList<LookupRow>('/settlement-structure-view'),
    getLoanPurposes(),
    getPartnerScores(),
    getLoanFeeSetting(),
    getCoMakerRequired(),
  ])

  return {
    currencies: live(currencies).map(row => String(row.CurrencyCd).trim()),
    terms: live(terms).map(row => ({ id: Number(row.TermTypeID), label: String(row.TermName) })),
    tenures: live(tenures).map(row => ({ id: Number(row.TenureDurationID), label: t('UI_MONTHS_2', { Duration: row.Duration }) })),
    settlements: live(settlements).map(row => ({ id: Number(row.SettlementStructID), label: String(row.Name) })),
    purposes,
    scores,
    feeSetting,
    coMakerRequired,
  }
}

// A setting that can't be read gives free input on the form; the API still applies the setting when saving
export async function getLoanFeeSetting(): Promise<FeeSetting | null> {
  const [row] = await getList<LookupRow>('/loan-fee-setting-view').catch(() => [])
  if (!row) return null
  if (Number(row.FeePct) > 0) return { type: 'PCT', value: String(row.FeePct) }
  if (Number(row.FeeAmt) > 0) return { type: 'AMT', value: String(row.FeeAmt) }
  return null
}

// Scores of every partner the user can see. A score that can't be read leaves the grade blank, never the page down.
export async function getPartnerScores(): Promise<Record<number, ScoreSummary>> {
  const rows = await getList<LookupRow>('/partner-score-view').catch(() => [])
  return Object.fromEntries(rows.map(row => [Number(row.PartnerProfileID), {
    grade: String(row.Grade),
    creditScore: Number(row.CreditScore),
    suggestedMax: String(row.SuggestedMax ?? '0'),
  }]))
}

// Every number behind each visible partner's score, for the Credit Score page
export async function getPartnerScoreRows(): Promise<ScoreRow[]> {
  return getList<ScoreRow>('/partner-score-view').catch(() => [])
}

export async function getPartnerScoreDetails(id: number): Promise<ScoreDetails | null> {
  const body = await getRecord<{ Score: ScoreRow; Kpis: LookupRow[]; Ratings: LookupRow[] }>(`/partner-score/${id}`)
  if (!body) return null
  return {
    score: body.Score,
    kpis: body.Kpis.map(row => ({ id: Number(row.PartnerKpiID), label: String(row.Name) })),
    ratings: body.Ratings.filter(row => !row.KpiDeleted).map(row => ({
      kpiId: Number(row.PartnerKpiID),
      kpiName: String(row.KpiName),
      rating: row.Rating === null || row.Rating === undefined ? null : Number(row.Rating),
      remarks: String(row.Remarks ?? ''),
      ratedBy: String(row.RatedBy ?? ''),
      ratedDt: String(row.RatedDt ?? ''),
    })),
  }
}

// Configuration-tables lists. A list that can't be read gives no choices rather than taking the page down.
const listOptions = (rows: LookupRow[], idField: string): ListOption[] =>
  rows.map(row => ({ id: Number(row[idField]), label: String(row.Name), deleted: Boolean(row.Deleted) }))

export async function getLoanPurposes(): Promise<ListOption[]> {
  const rows = await getList<LookupRow>('/loan-purpose-view').catch(() => [])
  return listOptions(rows, 'LoanPurposeID')
}

export async function getAssignableUsers(): Promise<Option[]> {
  const rows = await getList<LookupRow>('/assignable-user-view')
  return rows.map(row => ({ id: Number(row.AdminUserID), label: String(row.Username) }))
}

export async function getPartnerLookups(): Promise<PartnerLookups> {
  const [countries, provinces, cities, zipCodes, rules, sources, types] = await Promise.all([
    getList<LookupRow>('/country-view'),
    getList<LookupRow>('/province-view'),
    getList<LookupRow>('/city-view'),
    getList<LookupRow>('/zipcode-view'),
    getPartnerFieldRules().catch(() => null),
    getList<LookupRow>('/income-source-view').catch(() => []),
    getList<LookupRow>('/income-source-type-view').catch(() => []),
  ])

  return {
    countries: live(countries).map(row => ({
      id: Number(row.CountryID),
      label: String(row.CountryName),
      code: String(row.CountryCd).trim(),
    })),
    provinces: live(provinces).map(row => ({
      id: Number(row.ProvinceID),
      label: String(row.ProvinceName),
      countryId: Number(row.CountryID),
    })),
    cities: live(cities).map(row => ({
      id: Number(row.CityID),
      label: String(row.CityName),
      provinceId: Number(row.ProvinceID),
    })),
    zipCodes: live(zipCodes).map(row => ({
      id: Number(row.ZIPCodeID),
      label: String(row.ZipCode),
      cityId: Number(row.CityID),
    })),
    incomeSources: listOptions(sources, 'IncomeSourceID'),
    incomeTypes: types.map(row => ({ ...listOptions([row], 'IncomeSourceTypeID')[0], sourceId: Number(row.IncomeSourceID) })),
    required: rules ? Object.fromEntries(rules.map(rule => [rule.code, rule.required])) : FALLBACK_REQUIRED,
  }
}
