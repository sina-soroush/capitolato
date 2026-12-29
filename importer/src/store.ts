import knex, { type Knex } from 'knex'
import type { Entry } from './notice.ts'

const CHUNK = 500

export type Counts = { found: number; added: number; changed: number; skipped: number }

export function connect(url = process.env.DATABASE_URL): Knex {
  if (!url) throw new Error('DATABASE_URL is not set')
  return knex({ client: 'pg', connection: url, pool: { min: 0, max: 2 } })
}

/** Saves everything or nothing. Doing it again with the same notices changes nothing. */
export async function save(db: Knex, entries: Entry[], skipped: number): Promise<Counts> {
  return db.transaction(async (trx) => {
    // A second import waits here until this one is done.
    await trx.raw('lock table imports in share row exclusive mode')

    const ids = entries.map(({ tender }) => tender.id)
    const known = new Map<string, string>(
      (await trx('tenders').whereIn('id', ids).select('id', 'publication_number')).map((row) => [
        row.id,
        row.publication_number,
      ]),
    )
    for (const part of chunks(entries.map(({ tender }) => tender))) {
      await trx('tenders').insert(part).onConflict('id').merge()
    }
    await trx('lots').whereIn('tender_id', ids).delete()
    for (const part of chunks(entries.flatMap(({ lots }) => lots))) {
      await trx('lots').insert(part)
    }

    const counts: Counts = {
      found: entries.length + skipped,
      added: entries.filter(({ tender }) => !known.has(tender.id)).length,
      // TED never edits a published notice. A correction gets a number of its own.
      changed: entries.filter(({ tender }) => {
        const number = known.get(tender.id)
        return number !== undefined && number !== tender.publication_number
      }).length,
      skipped,
    }
    await trx('imports').insert(counts)
    return counts
  })
}

function chunks<T>(rows: T[]): T[][] {
  const parts: T[][] = []
  for (let i = 0; i < rows.length; i += CHUNK) parts.push(rows.slice(i, i + CHUNK))
  return parts
}
