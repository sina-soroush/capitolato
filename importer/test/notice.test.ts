import { describe, expect, it } from 'vitest'
import { kindOf } from '../src/kinds.ts'
import { readNotice } from '../src/notice.ts'
import { notice } from './saved.ts'

describe('readNotice', () => {
  it('reads a tender', () => {
    const { tender, lots } = readNotice(notice('907319-2026'))

    expect(tender).toEqual({
      id: '09436d9e-422a-4b1e-8e3d-748f6335d8f0',
      publication_number: '907319-2026',
      published_on: '2026-12-29',
      title: 'Piattaforma software di digital twin per la gestione evoluta dei servizi di building',
      official_title: expect.stringMatching(/^PROCEDURA APERTA AI SENSI/),
      description: null,
      buyer: 'Cassa Depositi e Prestiti S.p.A.',
      city: 'Roma',
      kind: 'development',
      cpv_codes: ['72200000', '72210000'],
      regions: ['ITI4'],
      nature: 'services',
      procedure: 'open',
      value: '942600.00',
      currency: 'EUR',
      first_deadline: new Date('2027-01-15T11:00:00Z'),
      last_deadline: new Date('2027-01-15T11:00:00Z'),
      documents_url: expect.stringContaining('opportunityId=26214'),
      submission_url: 'https://portaleacquisti.cdp.it/',
    })
    expect(lots).toHaveLength(1)
  })

  it('reads the value and the deadline of every lot', () => {
    const { lots } = readNotice(notice('905914-2026'))

    expect(lots.map(({ number, value }) => [number, value])).toEqual([
      [1, '1875390.66'],
      [2, '1002084.66'],
      [3, '2095785.87'],
    ])
    expect(lots[2]?.title).toMatch(/Lotto 3$/)
    expect(lots[2]?.deadline).toEqual(new Date('2027-01-28T11:30:00Z'))
  })

  it('does not guess which lot a value belongs to when some are missing', () => {
    const { lots, tender } = readNotice(
      notice('905914-2026', { 'estimated-value-lot': ['1875390.66', '2095785.87'] }),
    )

    expect(lots.map(({ value }) => value)).toEqual([null, null, null])
    expect(tender.value).toBe('4973261.19')
  })

  it('keeps the first and the last deadline when lots close on different days', () => {
    const { tender } = readNotice(
      notice('905914-2026', {
        'deadline-receipt-tender-date-lot': [
          '2027-02-10+01:00',
          '2027-01-28+01:00',
          '2027-01-30+01:00',
        ],
      }),
    )

    expect(tender.first_deadline).toEqual(new Date('2027-01-28T11:30:00Z'))
    expect(tender.last_deadline).toEqual(new Date('2027-02-10T11:30:00Z'))
  })

  it('takes the earliest time when it is not clear which day it belongs to', () => {
    const { tender } = readNotice(
      notice('905914-2026', {
        'deadline-receipt-tender-time-lot': ['18:00:00+01:00', '10:00:00+01:00'],
      }),
    )

    expect(tender.first_deadline).toEqual(new Date('2027-01-28T09:00:00Z'))
  })

  it('uses the deadline for requests when a procedure starts with one', () => {
    const { tender } = readNotice(
      notice('907319-2026', {
        'procedure-type': 'restricted',
        'deadline-receipt-tender-date-lot': undefined,
        'deadline-receipt-tender-time-lot': undefined,
        'deadline-receipt-request-date-lot': ['2027-07-01+02:00'],
      }),
    )

    expect(tender.first_deadline).toEqual(new Date('2027-07-01T21:59:59Z'))
  })

  it('copes with a notice that states no place and no documents', () => {
    expect(readNotice(notice('906755-2026')).tender.regions).toEqual([])
    expect(readNotice(notice('906330-2026')).tender).toMatchObject({
      buyer: 'Terna SpA, Terna Rete Italia SpA',
      documents_url: null,
    })
  })

  it('reads what buyers type in odd ways', () => {
    const { tender } = readNotice(
      notice('907319-2026', {
        'title-proc': { ita: 'SERVIZI PER IL COMUNE DI SANT&#8217;ELIA' },
        'buyer-name': { ita: ['Comune di Sant&#039;Elia'] },
        'buyer-city': { ita: ["Sant'Elia (FR)"] },
      }),
    )

    expect(tender).toMatchObject({
      title: 'Servizi per il Comune di Sant’Elia',
      official_title: 'SERVIZI PER IL COMUNE DI SANT’ELIA',
      buyer: "Comune di Sant'Elia",
      city: "Sant'Elia",
    })
  })

  it('does not take a street for a town', () => {
    const { tender } = readNotice(
      notice('907319-2026', { 'buyer-city': { ita: ['Piazza Simonetti 36'] } }),
    )

    expect(tender.city).toBeNull()
  })

  it('looks further when the title only names the procedure', () => {
    const procedure = { 'title-proc': { ita: 'Procedura aperta telematica' } }
    const description = 'APPALTO DEI SERVIZI INFORMATICI PER L’AGENDA URBANA. Il termine è fissato…'

    const oneLot = readNotice(
      notice('907319-2026', { ...procedure, 'title-lot': { ita: ['SERVIZIO AUTOVELOX'] } }),
    )
    const threeLots = readNotice(
      notice('905914-2026', { ...procedure, 'description-proc': { ita: description } }),
    )
    const nothing = readNotice(
      notice('905914-2026', { ...procedure, 'description-proc': undefined }),
    )

    expect(oneLot.tender.title).toBe('Servizio autovelox')
    expect(threeLots.tender.title).toBe('Servizi informatici per l’agenda urbana')
    expect(nothing.tender.title).toBe('Procedura aperta telematica')
    expect(oneLot.tender.official_title).toBe('Procedura aperta telematica')
  })

  it.each(['-1', '0.00', undefined])('treats a value of %s as not stated', (value) => {
    const { tender } = readNotice(notice('907319-2026', { 'estimated-value-proc': value }))

    expect(tender).toMatchObject({ value: null, currency: null })
  })

  it('accepts web addresses only', () => {
    const { tender } = readNotice(
      notice('907319-2026', {
        'document-url-lot': ['javascript:alert(1)', 'www.example.it/gara'],
        'submission-url-lot': ['vedi disciplinare'],
      }),
    )

    expect(tender.documents_url).toBe('https://www.example.it/gara')
    expect(tender.submission_url).toBeNull()
  })

  it('falls back to another language', () => {
    const { tender } = readNotice(
      notice('907319-2026', { 'title-proc': { deu: 'Wartung der Landessoftware' } }),
    )

    expect(tender.title).toBe('Wartung der Landessoftware')
  })

  it.each([
    ['the id', { 'procedure-identifier': undefined }],
    ['the title', { 'title-proc': { ita: ' ' } }],
    ['a deadline', { 'deadline-receipt-tender-date-lot': [] }],
    ['a readable deadline', { 'deadline-receipt-tender-date-lot': ['15/01/2027'] }],
  ])('refuses a notice without %s', (_, changes) => {
    expect(() => readNotice(notice('907319-2026', changes))).toThrow()
  })
})

describe('kindOf', () => {
  it.each([
    [['72230000'], 'development'],
    [['72268000'], 'software'],
    [['72416000'], 'software'],
    [['72500000'], 'services'],
    [['72512000'], 'data'],
    [['72267000'], 'support'],
    [['72220000'], 'consulting'],
    [['48218000'], 'software'],
    [['48820000'], 'systems'],
    [['72000000'], 'services'],
    [['30200000', '72310000'], 'data'],
  ])('%s is %s', (codes, kind) => {
    expect(kindOf(codes)).toBe(kind)
  })
})
