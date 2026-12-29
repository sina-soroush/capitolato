import type {
  Alert,
  AnswerEvent,
  Evaluation,
  Finding,
  Overview,
  Tender,
  TenderDetail,
  TenderDocument,
} from '../api'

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

export const finding = (changes: Partial<Finding> = {}): Finding => ({
  topic: 'turnover',
  answer: 'Almeno 720.000 euro.',
  page: 8,
  quote: 'un fatturato globale non inferiore a € 720.000,00',
  ...changes,
})

export const rules = (changes: Partial<TenderDocument> = {}): TenderDocument => ({
  id: 'rules',
  tender_id: 'digital-twin',
  name: 'disciplinare.pdf',
  status: 'ready',
  problem: null,
  pages: 34,
  findings: [finding(), finding({ topic: 'visit', answer: null, page: null, quote: null })],
  other_deadline: null,
  ...changes,
})

const measured = { date: '2026-12-29', model: 'some-model' }

export const evaluation: Evaluation = {
  search: {
    ...measured,
    queries: 63,
    found: {
      words: { first: 0.71, among_five: 0.9 },
      meaning: { first: 0.68, among_five: 0.89 },
      both: { first: 0.76, among_five: 0.94 },
    },
  },
  topics: {
    ...measured,
    answers: [
      {
        document: 'a',
        held_out: false,
        topic: 'visit',
        verdict: 'right',
        answer: 'No.',
        expected: 'No.',
      },
      {
        document: 'b',
        held_out: true,
        topic: 'team',
        verdict: 'invented',
        answer: 'Due.',
        expected: null,
      },
    ],
  },
  questions: {
    ...measured,
    tenders: 105,
    answers: [
      {
        about: 'tenders',
        held_out: false,
        question: 'Quante gare nel Lazio?',
        document: null,
        answer: '39 [1].',
        expected: '39.',
        right: true,
      },
      {
        about: 'document',
        held_out: true,
        question: 'Quanto dura?',
        document: 'a',
        answer: '12 mesi.',
        expected: '24 mesi.',
        right: false,
      },
    ],
  },
}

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
      assistant: true,
      alerts: true,
    } as Overview,
    documents: [] as TenderDocument[],
    upload: rules(),
    events: [] as AnswerEvent[],
    alert: undefined as Alert | undefined,
    evaluation: evaluation as Evaluation | undefined,
    refuse: 0,
    down: false,
    searches: [] as Record<string, string>[],
    sent: [] as { path: string; body: unknown }[],

    async fetch(address: string, { method = 'GET', body }: RequestInit = {}) {
      if (api.down) throw new TypeError('Failed to fetch')
      const url = new URL(address, 'http://localhost')
      const path = url.pathname.replace('/api/v1', '')
      if (method !== 'GET') {
        api.sent.push({
          path: `${method} ${path}${url.search}`,
          body: typeof body === 'string' ? JSON.parse(body) : body,
        })
        if (api.refuse) return new Response('Refused', { status: api.refuse })
      }
      if (path === '/evaluation' && api.evaluation) return Response.json(api.evaluation)
      if (path === '/ask') {
        return new Response(api.events.map((event) => `${JSON.stringify(event)}\n`).join(''))
      }
      if (path.endsWith('/documents')) {
        api.documents.push(api.upload)
        return Response.json(api.upload, { status: 201 })
      }
      if (path.startsWith('/alerts') && method !== 'GET') return new Response(null, { status: 204 })
      if (path.startsWith('/alerts/') && api.alert) return Response.json(api.alert)
      const document = api.documents.find(({ id }) => path === `/documents/${id}`)
      if (document && method === 'DELETE') return new Response(null, { status: 204 })
      if (document) return Response.json(document)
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
