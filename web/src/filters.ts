import { useSearchParams } from 'react-router'
import { type Filters, KINDS, type Kind } from './api'
import { text } from './text'

export const MAX_VALUES = ['250000', '500000', '1000000', '5000000']
export const DAYS = ['7', '14', '21', '30']

const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | '' =>
  allowed.find((one) => one === value) ?? ''

const amount = (value: string | null) => (/^[1-9]\d{0,8}$/.test(value ?? '') ? value! : '')

/** The filters live in the address, so that a search can be shared or bookmarked. */
export function useFilters() {
  const [params, setParams] = useSearchParams()

  const filters: Filters = {
    q: params.get('q') ?? '',
    kind: oneOf<Kind>(params.get('kind'), KINDS),
    region: oneOf(params.get('region'), Object.keys(text.it.regions)),
    max: amount(params.get('max')),
    days: Number(params.get('days')) > 365 ? '' : amount(params.get('days')),
  }

  const change = (changes: Partial<Filters>) => {
    const next = Object.entries({ ...filters, ...changes }).filter(([, value]) => value)
    setParams(new URLSearchParams(next), { replace: true })
  }

  return { filters, change, active: Object.values(filters).some(Boolean) }
}
