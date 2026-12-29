import type { Overview, Tender, TenderDetail } from '../api'

export const NOW = new Date('2026-12-29T15:00:00Z')

export const tender = (changes: Partial<Tender> = {}): Tender => ({
  id: 'digital-twin',
  title: 'Piattaforma software di digital twin',
  buyer: 'Cassa Depositi e Prestiti S.p.A.',
  city: 'Roma',
  kind: 'development',
  regions: ['ITI4'],
  value: '942600.00',
  currency: 'EUR',
  lot_count: 1,
  published_on: '2026-12-29',
  closes_at: '2027-01-15T11:00:00Z',
  ...changes,
})

export const detail = (changes: Partial<TenderDetail> = {}): TenderDetail => ({
  ...tender(),
  publication_number: '907319-2026',
  official_title: 'PROCEDURA APERTA PER L’AFFIDAMENTO DI UNA PIATTAFORMA SOFTWARE DI DIGITAL TWIN',
  description: null,
  cpv_codes: ['72200000', '72210000'],
  nature: 'services',
  procedure: 'open',
  documents_url: 'https://portaleacquisti.cdp.it/26214',
  submission_url: null,
  ted_url: 'https://ted.europa.eu/it/notice/-/detail/907319-2026',
  lots: [{ number: 1, title: null, value: '942600.00', deadline: null }],
  ...changes,
})

/** Answers like the real API. A test can change what it knows, or take it down. */
export function fakeApi() {
  const api = {
    tenders: [
      tender({ id: 'soon', title: 'Portale dei servizi', closes_at: '2026-12-31T11:00:00Z' }),
      tender(),
      tender({ id: 'lots', title: 'Automazione', value: null, currency: null, lot_count: 3 }),
    ],
    total: undefined as number | undefined,
    withoutValue: 0,
    detail: detail(),
    overview: {
      updated_at: '2026-12-29T05:12:00Z',
      open: 3,
      kinds: { development: 2, support: 1 },
      regions: { ITC1: 1, ITI4: 2 },
    } as Overview,
    down: false,
    searches: [] as Record<string, string>[],

    async fetch(address: string) {
      if (api.down) throw new TypeError('Failed to fetch')
      const url = new URL(address, 'http://localhost')
      if (url.pathname === '/api/v1/overview') return Response.json(api.overview)
      if (url.pathname === '/api/v1/tenders') {
        api.searches.push(Object.fromEntries(url.searchParams))
        const offset = Number(url.searchParams.get('offset'))
        return Response.json({
          total: api.total ?? api.tenders.length,
          without_value: api.withoutValue,
          tenders: offset ? [tender({ id: 'more', title: 'Seconda pagina' })] : api.tenders,
        })
      }
      if (url.pathname === `/api/v1/tenders/${api.detail.id}`) return Response.json(api.detail)
      return new Response('Not found', { status: 404 })
    },
  }
  return api
}
