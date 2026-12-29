// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { LanguageProvider } from './language'
import { detail, fakeApi, finding, NOW, rules, tender } from './test/api'

let api: ReturnType<typeof fakeApi>
let address = ''
const user = userEvent.setup()

beforeEach(() => {
  api = fakeApi()
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.stubGlobal('fetch', api.fetch)
  vi.stubGlobal('scrollTo', async () => {}) // Newer browsers return a promise.
  localStorage.setItem('language', 'en')
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function Address() {
  const { pathname, search } = useLocation()
  address = pathname + search
  return null
}

function open(path = '/') {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <LanguageProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
          <Address />
        </MemoryRouter>
      </LanguageProvider>
    </QueryClientProvider>,
  )
}

const blank = (name: string) => screen.getByRole('combobox', { name })
const words = () => screen.getByRole('searchbox', { name: 'Words to look for' })
const lastSearch = () => api.searches.at(-1)

describe('the list', () => {
  it('puts tenders under the day they close', async () => {
    open()
    expect(await screen.findByText('3 open tenders')).toBeTruthy()

    const days = screen.getAllByRole('heading', { level: 2 })
    expect(days.map((day) => day.textContent?.replace(/\s+/g, ' '))).toEqual([
      expect.stringMatching(/^31 .*December.*Thursday.*in 2 days$/),
      expect.stringMatching(/^15 .*January.*Friday.*in 17 days$/),
    ])
    const friday = screen.getByRole('region', { name: /^15/ })
    expect(within(friday).getAllByRole('listitem')).toHaveLength(2)
    expect(friday.textContent).toContain('€942,600')
    expect(friday.textContent).toContain('Value not stated3 lots')
  })

  it('offers only what there is to choose', async () => {
    open()
    await waitFor(() =>
      expect(
        within(blank('Region'))
          .getAllByRole('option')
          .map((one) => one.textContent),
      ).toEqual(['in all of Italy', 'in Lazio', 'in Piedmont']),
    )
  })

  it('searches as soon as a blank is filled in, and keeps the search in the address', async () => {
    open()
    await screen.findByText('3 open tenders')

    await user.selectOptions(blank('Region'), 'in Piedmont')
    await user.selectOptions(blank('Value'), 'worth up to €500,000')
    await user.selectOptions(blank('Time left'), 'with at least 2 weeks left')

    await waitFor(() =>
      expect(lastSearch()).toEqual({
        region: 'ITC1',
        max_value: '500000',
        min_days: '14',
        limit: '50',
        offset: '0',
      }),
    )
    expect(address).toBe('/?region=ITC1&max=500000&days=14')
    expect(await screen.findByText('3 tenders found')).toBeTruthy()
  })

  it('waits until you stop typing', async () => {
    open()
    await screen.findByText('3 open tenders')

    await user.type(words(), 'cloud ')

    await waitFor(() => expect(lastSearch()?.q).toBe('cloud'))
    expect(api.searches).toHaveLength(2)
  })

  it('opens a shared search and starts again', async () => {
    open('/?q=cloud&kind=development&region=nowhere')
    expect(words()).toHaveProperty('value', 'cloud')
    await waitFor(() => expect(lastSearch()).toMatchObject({ q: 'cloud', kind: 'development' }))
    expect(lastSearch()?.region).toBeUndefined()

    await user.click(screen.getByRole('button', { name: 'Start again' }))

    expect(address).toBe('/')
    expect(words()).toHaveProperty('value', '')
  })

  it('loads the rest of a long list', async () => {
    api.total = 51
    open()

    await user.click(await screen.findByRole('button', { name: 'Show more tenders' }))

    expect(await screen.findByText('Seconda pagina')).toBeTruthy()
    expect(lastSearch()?.offset).toBe('50')
    expect(screen.queryByRole('button', { name: 'Show more tenders' })).toBeNull()
  })

  it('mentions tenders that a limit on the value leaves out', async () => {
    api.withoutValue = 2
    open('/?max=250000')

    expect(await screen.findByText(/^2 more tenders match/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Show every value' }))

    expect(address).toBe('/')
  })

  it('says so when nothing matches', async () => {
    api.tenders = []
    open('/?q=cobol')

    expect(await screen.findByText('No open tender matches this search.')).toBeTruthy()
  })

  it('offers another try after a problem', async () => {
    api.down = true
    open()
    expect((await screen.findByRole('alert')).textContent).toMatch(/did not load/)

    api.down = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('3 open tenders')).toBeTruthy()
  })

  it('switches to Italian and remembers it', async () => {
    open()
    await user.click(screen.getByRole('button', { name: 'Italiano' }))

    expect(await screen.findByText('3 gare aperte')).toBeTruthy()
    expect(screen.getAllByText(/942\.600\s€/)).toBeTruthy()
    expect(document.documentElement.lang).toBe('it')
    expect(localStorage.getItem('language')).toBe('it')
  })
})

describe('a tender', () => {
  it('shows the details and leads back to the same search', async () => {
    api.detail = detail({ lot_count: 2, lots: [lot(1, '400000'), lot(2, '542600')] })
    open('/?region=ITI4')

    await user.click(await screen.findByRole('link', { name: tender().title }))

    expect(await screen.findByRole('heading', { level: 1, name: tender().title })).toBeTruthy()
    expect(screen.getByText('at 12:00')).toBeTruthy()
    expect(screen.getByText('€542,600')).toBeTruthy()
    expect(screen.getByText(/^PROCEDURA APERTA/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open the tender documents' })).toHaveProperty(
      'href',
      'https://portaleacquisti.cdp.it/26214',
    )

    await user.click(screen.getByRole('link', { name: 'All tenders' }))
    expect(address).toBe('/?region=ITI4')
  })

  it('says so when the notice has no link to the documents', async () => {
    api.detail = detail({ documents_url: null })
    open('/tender/digital-twin')

    expect(await screen.findByText(/does not say where the documents are/)).toBeTruthy()
  })

  it('explains an address that leads nowhere', async () => {
    open('/tender/unknown')

    expect((await screen.findByRole('alert')).textContent).toMatch(/There is no such tender/)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('the documents of a tender', () => {
  const file = new File(['%PDF-'], 'disciplinare.pdf', { type: 'application/pdf' })
  const choose = () => screen.findByLabelText(/^(Upload|Add) a PDF$/)

  it('shows what an uploaded document asks for, with the page', async () => {
    open('/tender/digital-twin')
    await user.upload(await choose(), file)

    const page = await screen.findByRole('link', { name: 'Page 8 of disciplinare.pdf' })
    expect(page).toHaveProperty('href', expect.stringMatching(/\/documents\/rules\/file#page=8$/))
    expect(screen.getByText('Almeno 720.000 euro.')).toBeTruthy()
    expect(screen.getByText(/^un fatturato globale/)).toBeTruthy()
    expect(screen.getByText('34 pages read')).toBeTruthy()
    expect(screen.getByText('Not found in the document: site visit.')).toBeTruthy()
    expect(api.sent).toEqual([
      { path: 'POST /tenders/digital-twin/documents?name=disciplinare.pdf', body: file },
    ])
  })

  it('remembers them, and forgets them on request', async () => {
    api.documents = [rules()]
    localStorage.setItem('documents:digital-twin', 'rules gone')
    open('/tender/digital-twin')
    await screen.findByText('Almeno 720.000 euro.')
    await waitFor(() => expect(localStorage.getItem('documents:digital-twin')).toBe('rules'))

    await user.click(screen.getByRole('button', { name: 'Remove disciplinare.pdf' }))

    expect(screen.queryByText('Almeno 720.000 euro.')).toBeNull()
    expect(localStorage.getItem('documents:digital-twin')).toBe('')
    expect(api.sent).toEqual([{ path: 'DELETE /documents/rules', body: undefined }])
  })

  it('warns about answers without proof and about another deadline', async () => {
    const deadline = finding({ topic: 'deadline', answer: 'L’11 gennaio 2027.', page: 15 })
    const findings = [deadline, finding({ quote: null })]
    api.documents = [rules({ findings, other_deadline: '2027-01-11' })]
    localStorage.setItem('documents:digital-twin', 'rules')
    open('/tender/digital-twin')

    expect(await screen.findByText(/^Please check: no sentence/)).toBeTruthy()
    expect(
      screen.getByText(/^The document says 11 January 2027, the notice 15 January 2027/),
    ).toBeTruthy()
  })

  it('says how far it is and what went wrong', async () => {
    api.documents = [
      rules({ id: 'a', status: 'reading', findings: [finding()] }),
      rules({ id: 'b', status: 'waiting', pages: null, findings: [] }),
      rules({ id: 'c', status: 'failed', problem: 'scanned', pages: null, findings: [] }),
    ]
    localStorage.setItem('documents:digital-twin', 'a b c')
    open('/tender/digital-twin')

    expect(await screen.findByText('Reading, 1 of 13')).toBeTruthy()
    expect(await screen.findByText('Waiting')).toBeTruthy()
    expect(await screen.findByText(/^The PDF contains only images/)).toBeTruthy()
  })

  it('explains why a file was refused', async () => {
    api.refuse = 413
    open('/tender/digital-twin')
    await user.upload(await choose(), file)
    expect((await screen.findByRole('alert')).textContent).toBe('The file is larger than 20 MB.')
  })

  it('are not there without a language model', async () => {
    api.overview.assistant = false
    open('/tender/digital-twin')
    await screen.findByText('At a glance')
    expect(screen.queryByLabelText('Upload a PDF')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ask' })).toBeNull()
  })
})

describe('questions', () => {
  const question = () => screen.findByRole('textbox', { name: 'Your question' })

  it('are answered with numbered links to the sources', async () => {
    api.documents = [rules()]
    localStorage.setItem('documents:digital-twin', 'rules')
    api.events = [
      { type: 'looking', tool: 'search_documents' },
      { type: 'text', text: 'Un attimo.' },
      { type: 'restart' },
      { type: 'text', text: 'You need **€720,000** [4]' },
      { type: 'text', text: ' and there are 39 more [2, 4].' },
      {
        type: 'sources',
        sources: [
          { kind: 'search', number: 2, total: 39, address: '/?region=ITI4' },
          {
            kind: 'page',
            number: 4,
            document: 'rules',
            name: 'disciplinare.pdf',
            page: 8,
            heading: '6.2',
            text: '',
          },
        ],
      },
    ]
    open('/tender/digital-twin')
    await user.type(await question(), 'How much turnover?{Enter}')

    const sources = await screen.findByRole('list', { name: 'Sources' })
    expect(
      within(sources)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Page 8 of disciplinare.pdf', '39 tenders found'])
    const answer = screen.getByText(/^You need/)
    expect(answer.textContent).toBe('You need €720,0001 and there are 39 more21.')
    expect(api.sent[0].body).toEqual({
      question: 'How much turnover?',
      language: 'en',
      history: [],
      tender: 'digital-twin',
      documents: ['rules'],
    })
  })

  it('remember the conversation', async () => {
    api.events = [{ type: 'text', text: 'Two.' }]
    open('/ask')
    await user.click(await screen.findByRole('button', { name: /largest tender in Lombardy/ }))
    expect(await screen.findByText(/^This answer names no source/)).toBeTruthy()

    await user.type(await question(), 'And in Lazio?{Enter}')

    await waitFor(() => expect(api.sent).toHaveLength(2))
    expect(api.sent[1].body).toMatchObject({
      history: [{ question: 'What is the largest tender in Lombardy?', answer: 'Two.' }],
      documents: [],
    })
  })

  it('say so when there is no answer', async () => {
    open('/ask')
    api.events = [{ type: 'problem' }]
    await user.type(await question(), 'How many?{Enter}')
    expect((await screen.findByRole('alert')).textContent).toMatch(/^The answer did not arrive/)

    api.refuse = 429
    await user.type(await question(), 'How many?{Enter}')
    expect(await screen.findByText(/^Too many questions/)).toBeTruthy()
  })
})

describe('email alerts', () => {
  it('are made for the search on the screen', async () => {
    open('/?kind=development&max=500000')
    await user.click(await screen.findByRole('button', { name: 'Email me new ones' }))
    await user.type(screen.getByRole('textbox', { name: 'Your email' }), 'lucia@example.com')
    await user.click(screen.getByRole('button', { name: 'Email me' }))

    expect(await screen.findByText(/^Check the inbox of lucia@example.com/)).toBeTruthy()
    expect(api.sent).toEqual([
      {
        path: 'POST /alerts',
        body: {
          email: 'lucia@example.com',
          language: 'en',
          filters: { kind: 'development', max_value: '500000' },
        },
      },
    ])
  })

  it('start and stop with a button, not with the link itself', async () => {
    const filters = { q: 'cloud', kind: null, region: 'ITC1', max_value: '300000', min_days: 10 }
    api.alert = { confirmed: false, filters }
    open('/alert/secret')
    expect(
      await screen.findByText(
        'all IT tenders in Piedmont worth up to €300,000 with at least 10 days left that mention “cloud”',
      ),
    ).toBeTruthy()
    expect(api.sent).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Turn the alerts on' }))
    await user.click(await screen.findByRole('button', { name: 'Turn the alerts off' }))

    expect(await screen.findByText(/^The alerts are off/)).toBeTruthy()
    expect(api.sent.map(({ path }) => path)).toEqual([
      'POST /alerts/secret/confirm',
      'DELETE /alerts/secret',
    ])
  })

  it('that are gone say so', async () => {
    open('/alert/secret')
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not exist any more/)
  })
})

describe('how often the answers are right', () => {
  it('shows the figures, and the wrong answers next to the right ones', async () => {
    open('/quality')
    const lead = await screen.findByText(/^Measured on 29 December 2026 .* some-model/)
    expect(lead.textContent).toMatch(/on 105 tenders and 2 real documents/)
    const figures = screen.getAllByRole('definition').map((figure) => figure.textContent)
    expect(figures).toEqual(['1of 2', '1of 2', '59of 63'])
    expect(screen.getByText(/^0 wrong, 0 not found and 1 made up\. .* 0 of 1\.$/)).toBeTruthy()

    await user.click(screen.getByRole('checkbox', { name: 'Show only the wrong ones' }))

    expect(screen.queryByText('Quante gare nel Lazio?')).toBeNull()
    expect(screen.getByText('The right one: 24 mesi.')).toBeTruthy()
    expect(screen.getByText('The right one: The document does not mention it.')).toBeTruthy()
  })

  it('says so before the first measurement', async () => {
    api.evaluation = undefined
    open('/quality')
    expect(await screen.findByText('Nothing has been measured yet.')).toBeTruthy()
  })
})

const lot = (number: number, value: string) => ({ number, value, title: null, deadline: null })
