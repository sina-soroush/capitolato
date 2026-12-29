import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'

const SEARCH = 'https://api.ted.europa.eu/v3/notices/search'
const USER_AGENT = 'capitolato/0.1 (+https://github.com/sina-soroush/capitolato)'
const PAGE_SIZE = 250
const TIMEOUT = 30_000
const ATTEMPTS = 4

// TED also has a scope called ACTIVE, but it includes notices whose deadline has long passed.
const QUERY = [
  'buyer-country IN (ITA)',
  'classification-cpv IN (48000000 72000000)',
  'form-type IN (competition)',
  '(deadline-receipt-tender-date-lot>=today() OR deadline-receipt-request-date-lot>=today())',
].join(' AND ')

const FIELDS = [
  'publication-number',
  'publication-date',
  'procedure-identifier',
  'procedure-type',
  'contract-nature',
  'title-proc',
  'description-proc',
  'buyer-name',
  'buyer-city',
  'main-classification-proc',
  'classification-cpv',
  'place-of-performance-subdiv-lot',
  'estimated-value-proc',
  'estimated-value-cur-proc',
  'estimated-value-lot',
  'estimated-value-cur-lot',
  'identifier-lot',
  'title-lot',
  'deadline-receipt-tender-date-lot',
  'deadline-receipt-tender-time-lot',
  'deadline-receipt-request-date-lot',
  'deadline-receipt-request-time-lot',
  'document-url-lot',
  'submission-url-lot',
]

const Page = z.object({
  notices: z.array(z.unknown()),
  totalNoticeCount: z.number(),
  iterationNextToken: z.string().nullish(),
  timedOut: z.boolean(),
})
type Page = z.infer<typeof Page>

export class SourceError extends Error {}

type Options = {
  url?: string
  fetch?: typeof globalThis.fetch
  wait?: (milliseconds: number) => Promise<unknown>
}

/** Every Italian IT tender that can still be answered, as TED sends it. */
export async function openNotices(options: Options = {}): Promise<unknown[]> {
  const notices: unknown[] = []
  let page: Page
  let token: string | undefined
  do {
    page = await search(token, options)
    notices.push(...page.notices)
    token = page.iterationNextToken ?? undefined
  } while (page.notices.length > 0 && notices.length < page.totalNoticeCount)

  if (notices.length !== page.totalNoticeCount) {
    throw new SourceError(`TED sent ${notices.length} of ${page.totalNoticeCount} notices`)
  }
  return notices
}

async function search(token: string | undefined, options: Options): Promise<Page> {
  const { url = SEARCH, fetch = globalThis.fetch, wait = sleep } = options
  let problem = ''
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (attempt > 1) await wait(1000 * 2 ** attempt)
    let response: Response
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
        body: JSON.stringify({
          query: QUERY,
          fields: FIELDS,
          limit: PAGE_SIZE,
          scope: 'ALL',
          onlyLatestVersions: true,
          paginationMode: 'ITERATION',
          iterationNextToken: token,
        }),
        signal: AbortSignal.timeout(TIMEOUT),
      })
    } catch (error) {
      problem = error instanceof Error ? error.name : String(error)
      continue
    }
    if (response.ok) {
      const page = Page.safeParse(await response.json().catch(() => null))
      if (!page.success) throw new SourceError('TED sent something that is not a search result')
      if (!page.data.timedOut) return page.data
      problem = 'the search took too long on their side'
    } else {
      problem = `HTTP ${response.status}`
      if (response.status < 500 && response.status !== 429) {
        throw new SourceError(`TED refused the search (${problem}): ${await response.text()}`)
      }
    }
  }
  throw new SourceError(`TED failed ${ATTEMPTS} times in a row (${problem})`)
}
