import { decodeHTML } from 'entities'
import { z } from 'zod'
import { kindOf, type Kind } from './kinds.ts'
import { properName, readableTitle, saysWhat, withAccents } from './title.ts'

const list = z.array(z.string()).default([])
const text = z.record(z.string(), z.string())
const texts = z.record(z.string(), z.array(z.string()))
const amount = z.union([z.string(), z.number()]).transform(String)

const Notice = z.object({
  'publication-number': z.string().regex(/^\d+-\d{4}$/),
  'publication-date': z.string(),
  'procedure-identifier': z.guid(),
  'procedure-type': z.string().nullish(),
  'contract-nature': list,
  'title-proc': text,
  'description-proc': text.default({}),
  'buyer-name': texts,
  'buyer-city': texts.default({}),
  'main-classification-proc': list,
  'classification-cpv': list,
  'place-of-performance-subdiv-lot': list,
  'estimated-value-proc': amount.nullish(),
  'estimated-value-cur-proc': z.string().nullish(),
  'estimated-value-lot': z.array(amount).default([]),
  'estimated-value-cur-lot': list,
  'identifier-lot': list,
  'title-lot': texts.default({}),
  'deadline-receipt-tender-date-lot': list,
  'deadline-receipt-tender-time-lot': list,
  'deadline-receipt-request-date-lot': list,
  'deadline-receipt-request-time-lot': list,
  'document-url-lot': list,
  'submission-url-lot': list,
})

export type Lot = {
  tender_id: string
  number: number
  title: string | null
  value: string | null
  deadline: Date | null
}

export type Tender = {
  id: string
  publication_number: string
  published_on: string
  title: string
  official_title: string
  description: string | null
  buyer: string
  city: string | null
  kind: Kind
  cpv_codes: string[]
  regions: string[]
  nature: string | null
  procedure: string | null
  value: string | null
  currency: string | null
  first_deadline: Date
  last_deadline: Date
  documents_url: string | null
  submission_url: string | null
}

export type Entry = { tender: Tender; lots: Lot[] }

/** Throws when the notice lacks something a tender cannot do without. */
export function readNotice(raw: unknown): Entry {
  const notice = Notice.parse(raw)
  const id = notice['procedure-identifier']
  const officialTitle = tidy(italian(notice['title-proc']) ?? '')
  const description = tidy(italian(notice['description-proc']) ?? '')
  const city = town(italian(notice['buyer-city'])?.[0])
  const buyer = unique(
    (italian(notice['buyer-name']) ?? []).map((name) => properName(withAccents(tidy(name)))),
  ).join(', ')
  const cpvCodes = unique([...notice['main-classification-proc'], ...notice['classification-cpv']])
  const deadlines = readDeadlines(notice)
  const [first, last] = [Math.min(...deadlines.map(Number)), Math.max(...deadlines.map(Number))]
  const value = money(notice['estimated-value-proc'])
  const currency = notice['estimated-value-cur-proc'] ?? notice['estimated-value-cur-lot'][0]

  if (!officialTitle) throw new Error('no title')
  if (!deadlines.length) throw new Error('no deadline')

  // Lists about lots leave out what a lot does not state, without saying which lot that was.
  // They can only be matched when there is one entry for every lot.
  const lotIds = notice['identifier-lot']
  const perLot = <T>(values: T[] = []) => (values.length === lotIds.length ? values : [])
  const titles = perLot(italian(notice['title-lot'])).map(tidy)
  const values = perLot(notice['estimated-value-lot'])
  const lotDeadlines = perLot(deadlines)

  return {
    tender: {
      id,
      publication_number: notice['publication-number'],
      published_on: notice['publication-date'].slice(0, 10),
      title: readableTitle(
        withAccents(subject(officialTitle, titles, description)),
        `${buyer} ${city ?? ''}`,
      ),
      official_title: officialTitle,
      description: description && description !== officialTitle ? description : null,
      buyer,
      city,
      kind: kindOf(cpvCodes),
      cpv_codes: cpvCodes,
      regions: unique(
        notice['place-of-performance-subdiv-lot']
          .filter((code) => /^IT[C-I]\d/.test(code))
          .map((code) => code.slice(0, 4)),
      ),
      nature: notice['contract-nature'][0] ?? null,
      procedure: notice['procedure-type'] ?? null,
      value,
      currency: value ? (currency ?? 'EUR') : null,
      first_deadline: new Date(first),
      last_deadline: new Date(last),
      documents_url: webAddress(notice['document-url-lot']),
      submission_url: webAddress(notice['submission-url-lot']),
    },
    lots: lotIds.map((lotId, i) => ({
      tender_id: id,
      number: Number(lotId.replace(/\D/g, '')),
      title: titles[i] || null,
      value: money(values[i]),
      deadline: lotDeadlines[i] ?? null,
    })),
  }
}

/** TED sends "2027-01-15+01:00" and "12:00:00+01:00" in two separate lists. */
function readDeadlines(notice: z.infer<typeof Notice>): Date[] {
  const stage = notice['deadline-receipt-tender-date-lot'].length ? 'tender' : 'request'
  const dates = notice[`deadline-receipt-${stage}-date-lot`]
  const times = notice[`deadline-receipt-${stage}-time-lot`]
  const earliest = times.toSorted()[0] ?? '23:59:59'
  return dates.map((date, i) => instant(date, times.length === dates.length ? times[i]! : earliest))
}

function instant(date: string, time: string): Date {
  const [, day, zone = 'Z'] = date.match(/^(\d{4}-\d\d-\d\d)(Z|[+-]\d\d:\d\d)?$/) ?? []
  const hasZone = /(?:Z|[+-]\d\d:\d\d)$/.test(time)
  const result = new Date(`${day}T${time}${hasZone ? '' : zone}`)
  if (Number.isNaN(result.getTime())) throw new Error(`unreadable deadline ${date} ${time}`)
  return result
}

/** Some buyers' software sends "Sant&#039;Elia". */
const tidy = (value: string) => decodeHTML(value).replace(/\s+/g, ' ').trim()
const unique = <T>(values: T[]) => [...new Set(values)]

/** The Italian version, or else whichever there is: Bolzano also publishes in German. */
function italian<T>(versions: Record<string, T>): T | undefined {
  return versions.ita ?? Object.values(versions)[0]
}

/** When the title only says "Procedura aperta", the single lot or the description says more. */
function subject(officialTitle: string, lotTitles: string[], description: string): string {
  const others = [
    lotTitles.length === 1 ? lotTitles[0] : undefined,
    description.match(/^.{15,200}?(?=\.\s|\.?$)/)?.[0],
  ]
  return [officialTitle, ...others].find((title) => title && saysWhat(title)) ?? officialTitle
}

/** "Roma (RM)" and "roma" are both Roma. A few buyers enter their street here. */
function town(value: string | undefined): string | null {
  const name = withAccents(tidy(value ?? '')).replace(/\s*\(.*\)$/, '')
  return name && !/\d/.test(name) ? properName(name) : null
}

function money(value: string | null | undefined): string | null {
  return value && Number(value) > 0 ? value : null
}

function webAddress(addresses: string[]): string | null {
  const address = addresses.find((one) => /^(?:https?:\/\/|www\.)\S+$/i.test(one.trim()))?.trim()
  return address ? address.replace(/^www\./i, 'https://www.') : null
}
