// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { LanguageProvider } from './language'
import { detail, fakeApi, NOW, tender } from './test/api'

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

const lot = (number: number, value: string) => ({ number, value, title: null, deadline: null })
