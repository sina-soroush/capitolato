import type { Knex } from 'knex'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { importTenders } from '../src/import.ts'
import { connect } from '../src/store.ts'
import { notice, notices, type RawNotice } from './saved.ts'

const database = connect()
let db: Knex.Transaction

// Each test works inside a transaction that is never committed, so your own data stays as it is.
beforeEach(async () => {
  db = await database.transaction()
  await db('tenders').delete()
})
afterEach(() => db.rollback())
afterAll(() => database.destroy())

const warn = vi.fn()
const run = (list: RawNotice[]) => importTenders(db, { load: async () => list, warn })

describe('importTenders', () => {
  it('saves tenders with their lots', async () => {
    expect(await run(notices)).toEqual({ found: 6, added: 6, changed: 0, skipped: 0 })

    const [tender] = await db('tenders').where('publication_number', '905914-2026')
    expect(tender).toMatchObject({
      buyer: 'Alfa S.r.l.',
      value: '4973261.19',
      cpv_codes: ['72250000'],
      first_deadline: new Date('2027-01-28T11:30:00Z'),
    })
    const lots = await db('lots').where('tender_id', tender.id).orderBy('number')
    expect(lots.map((lot) => lot.value)).toEqual(['1875390.66', '1002084.66', '2095785.87'])
  })

  it('changes nothing the second time', async () => {
    await run(notices)
    const before = await everything()

    expect(await run(notices)).toEqual({ found: 6, added: 0, changed: 0, skipped: 0 })
    expect(await everything()).toEqual(before)
  })

  it('replaces a tender when a correction is published, but not as a new one', async () => {
    const added_at = new Date('2026-12-01T06:00:00Z')
    await run([notice('905914-2026')])
    await db('tenders').update({ added_at })

    const counts = await run([
      notice('905914-2026', {
        'publication-number': '1200-2027',
        'identifier-lot': ['LOT-0001'],
        'estimated-value-proc': '1875390.66',
      }),
    ])

    expect(counts).toMatchObject({ added: 0, changed: 1 })
    const { tenders, lots } = await everything()
    expect(tenders).toHaveLength(1)
    expect(tenders[0]).toMatchObject({
      publication_number: '1200-2027',
      value: '1875390.66',
      added_at,
    })
    expect(lots).toHaveLength(1)
  })

  it('uses the last of several notices about one tender', async () => {
    const older = notice('905914-2026')
    const newer = notice('905914-2026', { 'publication-number': '1200-2027' })

    await run([newer, older])

    expect((await everything()).tenders[0].publication_number).toBe('1200-2027')
  })

  it('keeps tenders that TED no longer lists', async () => {
    await run(notices)
    await run([notice('907319-2026')])

    expect((await everything()).tenders).toHaveLength(6)
  })

  it('skips a notice it cannot read, and says so', async () => {
    const readable = Array.from({ length: 10 }, (_, i) =>
      notice('907319-2026', {
        'procedure-identifier': `09436d9e-422a-4b1e-8e3d-748f6335d8${10 + i}`,
        'publication-number': `${i + 1}-2026`,
      }),
    )

    const counts = await run([...readable, notice('907274-2026', { 'title-proc': {} })])

    expect(counts).toMatchObject({ added: 10, skipped: 1 })
    expect(warn).toHaveBeenLastCalledWith('Skipped notice 907274-2026: no title')
  })

  it('saves nothing when too many notices are unreadable', async () => {
    const broken = notices.map((one, i) => (i < 2 ? { ...one, 'title-proc': {} } : one))

    await expect(run(broken)).rejects.toThrow('2 of 6 notices are unreadable')
    expect((await everything()).tenders).toEqual([])
  })
})

async function everything() {
  return {
    tenders: await db('tenders').orderBy('id'),
    lots: await db('lots').orderBy(['tender_id', 'number']),
  }
}
