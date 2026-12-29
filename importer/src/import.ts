import type { Knex } from 'knex'
import { readNotice, type Entry } from './notice.ts'
import { type Counts, save } from './store.ts'
import { openNotices, SourceError } from './ted.ts'

type Options = {
  load?: () => Promise<unknown[]>
  warn?: (message: string) => void
}

export async function importTenders(
  db: Knex,
  { load = () => openNotices({ url: process.env.TED_URL }), warn = console.warn }: Options = {},
): Promise<Counts> {
  const notices = await load()
  const entries: Entry[] = []
  for (const notice of notices) {
    try {
      entries.push(readNotice(notice))
    } catch (error) {
      const number = (notice as Record<string, unknown>)?.['publication-number']
      warn(`Skipped notice ${number}: ${error instanceof Error ? error.message : error}`)
    }
  }
  const skipped = notices.length - entries.length
  if (skipped > notices.length / 10) {
    throw new SourceError(`${skipped} of ${notices.length} notices are unreadable`)
  }
  return save(db, newest(entries), skipped)
}

/** One entry for each tender. When there are several notices about it, the last one counts. */
export function newest(entries: Entry[]): Entry[] {
  const byTender = new Map<string, Entry>()
  for (const entry of entries) {
    const other = byTender.get(entry.tender.id)
    if (!other || order(entry) > order(other)) byTender.set(entry.tender.id, entry)
  }
  return [...byTender.values()]
}

/** "907319-2026" is the 907319th notice of 2026. */
function order({ tender }: Entry): number {
  const [number = 0, year = 0] = tender.publication_number.split('-').map(Number)
  return year * 1e8 + number
}
