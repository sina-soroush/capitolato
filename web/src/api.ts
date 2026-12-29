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
}

export type Filters = {
  q: string
  kind: Kind | ''
  region: string
  max: string
  days: string
}

export const PAGE_SIZE = 50
const TIMEOUT = 15_000

export class ApiError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The API answered with ${status}`)
    this.status = status
  }
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
  })
  if (!response.ok) throw new ApiError(response.status)
  return response.json()
}

export function getTenders(filters: Filters, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
  if (filters.q) params.set('q', filters.q)
  if (filters.kind) params.set('kind', filters.kind)
  if (filters.region) params.set('region', filters.region)
  if (filters.max) params.set('max_value', filters.max)
  if (filters.days) params.set('min_days', filters.days)
  return get<TenderList>(`/tenders?${params}`, signal)
}

export const getTender = (id: string, signal: AbortSignal) =>
  get<TenderDetail>(`/tenders/${encodeURIComponent(id)}`, signal)

export const getOverview = (signal: AbortSignal) => get<Overview>('/overview', signal)
