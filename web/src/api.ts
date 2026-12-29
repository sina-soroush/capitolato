import type { Language } from './text'

export const KINDS = [
  'development',
  'support',
  'consulting',
  'software',
  'systems',
  'data',
  'services',
] as const
export type Kind = (typeof KINDS)[number]

export type Tender = {
  id: string
  title: string
  buyer: string
  city: string | null
  kind: Kind
  regions: string[]
  value: string | null
  currency: string | null
  lot_count: number
  published_on: string
  closes_at: string
}

export type Lot = {
  number: number
  title: string | null
  value: string | null
  deadline: string | null
}

export type TenderDetail = Tender & {
  publication_number: string
  official_title: string
  description: string | null
  cpv_codes: string[]
  nature: string | null
  procedure: string | null
  documents_url: string | null
  submission_url: string | null
  ted_url: string
  lots: Lot[]
}

export type TenderList = { total: number; without_value: number; tenders: Tender[] }

export type Overview = {
  updated_at: string | null
  open: number
  kinds: Partial<Record<Kind, number>>
  regions: Record<string, number>
  assistant: boolean
  alerts: boolean
}

export type Filters = {
  q: string
  kind: Kind | ''
  region: string
  max: string
  days: string
}

export const TOPICS = [
  'deadline',
  'questions',
  'duration',
  'turnover',
  'experience',
  'certificates',
  'team',
  'guarantee',
  'visit',
  'award',
  'subcontracting',
  'penalties',
  'payment',
] as const
export type Topic = (typeof TOPICS)[number]

export type Finding = {
  topic: Topic
  answer: string | null
  page: number | null
  quote: string | null
}

export type TenderDocument = {
  id: string
  tender_id: string
  name: string
  status: 'waiting' | 'reading' | 'ready' | 'failed'
  problem: 'broken' | 'locked' | 'scanned' | 'long' | 'model' | null
  pages: number | null
  findings: Finding[]
  other_deadline: string | null
}

export type Source =
  | { kind: 'tender'; number: number; id: string; title: string; buyer: string }
  | {
      kind: 'page'
      number: number
      document: string
      name: string
      page: number
      heading: string
      text: string
    }
  | { kind: 'search'; number: number; total: number; address: string | null }

export type Question = {
  question: string
  language: Language
  history: { question: string; answer: string }[]
  tender?: string
  documents: string[]
}

export type AnswerEvent =
  | { type: 'looking'; tool: 'search_tenders' | 'read_tender' | 'search_documents' }
  | { type: 'text'; text: string }
  | { type: 'restart' }
  | { type: 'sources'; sources: Source[] }
  | { type: 'problem' }

export type Alert = {
  confirmed: boolean
  filters: {
    q: string
    kind: Kind | null
    region: string | null
    max_value: string | null
    min_days: number
  }
}

type Measured<T> = T & { date: string; model: string }

export type CheckedTopic = {
  document: string
  held_out: boolean // Added at the end and never used to improve the answers.
  topic: Topic
  verdict: 'right' | 'wrong' | 'missed' | 'invented'
  answer: string | null
  expected: string | null
}

export type CheckedQuestion = {
  about: 'document' | 'tenders' | 'both' | 'missing' | 'planted'
  held_out: boolean
  question: string
  document: string | null
  answer: string
  expected: string
  right: boolean
}

export type Evaluation = {
  search: Measured<{
    queries: number
    found: Record<'words' | 'meaning' | 'both', { first: number; among_five: number }>
  }>
  topics: Measured<{ answers: CheckedTopic[] }>
  questions: Measured<{ tenders: number; answers: CheckedQuestion[] }>
}

export const PAGE_SIZE = 50
const TIMEOUT = 15_000
const API = '/api/v1'

export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The API answered with ${status}`)
    this.status = status
  }
}

async function send(path: string, options: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${API}${path}`, options)
  if (!response.ok) throw new ApiError(response.status)
  return response
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await send(path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
  })
  return response.json()
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** The website's search as the API wants it. */
const apiFilters = ({ q, kind, region, max, days }: Filters) =>
  Object.fromEntries(
    Object.entries({ q, kind, region, max_value: max, min_days: days }).filter(([, one]) => one),
  )

export function getTenders(filters: Filters, offset: number, signal: AbortSignal) {
  const page = { limit: String(PAGE_SIZE), offset: String(offset) }
  return get<TenderList>(
    `/tenders?${new URLSearchParams({ ...page, ...apiFilters(filters) })}`,
    signal,
  )
}

export const getTender = (id: string, signal: AbortSignal) =>
  get<TenderDetail>(`/tenders/${encodeURIComponent(id)}`, signal)

export const getOverview = (signal: AbortSignal) => get<Overview>('/overview', signal)

export const getEvaluation = (signal: AbortSignal) => get<Evaluation>('/evaluation', signal)

export async function uploadDocument(tender: string, file: File): Promise<TenderDocument> {
  const name = new URLSearchParams({ name: file.name.slice(-200) })
  const response = await send(`/tenders/${tender}/documents?${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf' },
    body: file,
  })
  return response.json()
}

export const getDocument = (id: string, signal: AbortSignal) =>
  get<TenderDocument>(`/documents/${id}`, signal)

export const deleteDocument = (id: string) => send(`/documents/${id}`, { method: 'DELETE' })

export const pageOf = (document: string, page = 1) =>
  `${API}/documents/${document}/file#page=${page}`

/** Gives the parts of the answer as soon as they are written. */
export async function* ask(
  question: Question,
  signal: AbortSignal,
): AsyncGenerator<AnswerEvent, void> {
  const response = await send('/ask', { ...json(question), signal })
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) return
    const lines = (rest + value).split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) yield JSON.parse(line)
  }
}

export const createAlert = (email: string, language: string, filters: Filters) =>
  send('/alerts', json({ email, language, filters: apiFilters(filters) }))

export const getAlert = (id: string, signal: AbortSignal) =>
  get<Alert>(`/alerts/${encodeURIComponent(id)}`, signal)

export const confirmAlert = (id: string) => send(`/alerts/${id}/confirm`, { method: 'POST' })

export const stopAlert = (id: string) => send(`/alerts/${id}`, { method: 'DELETE' })
