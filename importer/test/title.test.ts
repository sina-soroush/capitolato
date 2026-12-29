import { describe, expect, it } from 'vitest'
import { properName, readableTitle } from '../src/title.ts'

describe('readableTitle', () => {
  it.each([
    [
      'PROCEDURA APERTA AI SENSI DELL’ART. 71 DEL D.LGS N. 36/2023 PER L’AFFIDAMENTO IN SERVIZIO DI UNA PIATTAFORMA SOFTWARE DI DIGITAL TWIN',
      'Piattaforma software di digital twin',
    ],
    [
      "Gara europea a procedura aperta per l'affidamento dei servizi di manutenzione",
      'Servizi di manutenzione',
    ],
    ["GARA PER L'AFFIDAMENTO DEL CED", "Gara per l'affidamento del CED"],
    ['Fornitura prodotti e servizi MONGODB', 'Fornitura prodotti e servizi MONGODB'],
    ['MIGRAZIONE A M365 E\n SERVIZI SAAS, LOTTO II', 'Migrazione a M365 e servizi SaaS, lotto II'],
  ])('%s', (official, readable) => {
    expect(readableTitle(official)).toBe(readable)
  })

  it('keeps the capital letters of the city', () => {
    expect(readableTitle('SITO WEB DEL COMUNE DI FIDENZA', 'Fidenza (PR)')).toBe(
      'Sito web del comune di Fidenza',
    )
  })
})

describe('properName', () => {
  it.each([
    ['ROMA', 'Roma'],
    ["REGGIO NELL'EMILIA", "Reggio nell'Emilia"],
    ["L'AQUILA", "L'Aquila"],
    ['FIDENZA (PR)', 'Fidenza (PR)'],
    ['Salsomaggiore Terme', 'Salsomaggiore Terme'],
    ['ASST DEGLI SPEDALI CIVILI DI BRESCIA', 'ASST degli Spedali Civili di Brescia'],
    ['ALFA S.R.L.', 'Alfa S.R.L.'],
    ['CONSIP SPA', 'Consip SPA'],
    ['Cassa Depositi e Prestiti S.p.A.', 'Cassa Depositi e Prestiti S.p.A.'],
  ])('%s', (published, normal) => {
    expect(properName(published)).toBe(normal)
  })
})
