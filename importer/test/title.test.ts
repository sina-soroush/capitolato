import { describe, expect, it } from 'vitest'
import { properName, readableTitle, saysWhat, withAccents } from '../src/title.ts'

describe('readableTitle', () => {
  it.each([
    [
      'PROCEDURA APERTA AI SENSI DELL’ART. 71 DEL D.LGS N. 36/2023 PER L’AFFIDAMENTO IN SERVIZIO DI UNA PIATTAFORMA SOFTWARE DI DIGITAL TWIN',
      'Piattaforma software di digital twin',
    ],
    [
      'Procedura aperta per l’appalto relativo alla fornitura triennale di soluzioni software Microsoft',
      'Fornitura triennale di soluzioni software Microsoft',
    ],
    [
      'GARA EUROPEA A PROCEDURA APERTA PER LA STIPULAZIONE DI UN ACCORDO QUADRO TRIENNALE PER IL SERVIZIO DI DIGITALIZZAZIONE DELLE PRATICHE EDILIZIE',
      'Servizio di digitalizzazione delle pratiche edilizie',
    ],
    [
      'PROCEDURA COMPETITIVA CON NEGOZIAZIONE EX ART. 73 D.LGS. 36/2023, PUBBLICATA UTILIZZANDO LE SCHEDE DELLA PROCEDURA RISTRETTA PER MANCATA ATTIVAZIONE DELLE SCHEDE PROPRIE PER L’AFFIDAMENTO DI UNA SOLUZIONE APPLICATIVA GESTIONALE',
      'Soluzione applicativa gestionale',
    ],
    [
      'AFFIDAMENTO IN CONCESSIONE, CON LO STRUMENTO DELLA FINANZA DI PROGETTO, AI SENSI DELL’ART. 193 DEL D.LGS. 36/2023, del servizio di supporto alla gestione',
      'Servizio di supporto alla gestione',
    ],
    [
      'PROCEDURA APERTA PER L’AFFIDAMENTO, MEDIANTE ACCORDO QUADRO AI SENSI DELL’ART. 59 C. 3, DELLA FORNITURA DI LICENZE SCADA',
      'Fornitura di licenze SCADA',
    ],
    [
      'Procedura aperta per l’affidamento della “fornitura in locazione operativa di un sistema di Mobility Indoor” per l’Azienda AOUS',
      'Fornitura in locazione operativa di un sistema di Mobility Indoor per l’Azienda AOUS',
    ],
  ])('finds the subject of %s', (official, readable) => {
    expect(readableTitle(official)).toBe(readable)
  })

  it.each([
    ['GE2629- Rinnovo sottoscrizioni Atlassian', 'Rinnovo sottoscrizioni Atlassian'],
    [
      'ID 8503 – Tender_98990 - Fornitura in modalità SAAS di una piattaforma',
      'Fornitura in modalità SAAS di una piattaforma',
    ],
    [
      'ARIA_2026_480_F Affidamento dei servizi di sviluppo e manutenzione',
      'Servizi di sviluppo e manutenzione',
    ],
    ['M365 - servizi di migrazione', 'M365 - servizi di migrazione'],
    ['Cybersecurity - soluzioni (ID 2733)', 'Cybersecurity - soluzioni (ID 2733)'],
  ])('drops the reference in %s', (official, readable) => {
    expect(readableTitle(official)).toBe(readable)
  })

  it('keeps the words that the rest of the sentence needs', () => {
    expect(
      readableTitle("Gara per l'affidamento del noleggio e della manutenzione dei server"),
    ).toBe('Affidamento del noleggio e della manutenzione dei server')
    expect(readableTitle("GARA PER L'AFFIDAMENTO DEL CED")).toBe("Gara per l'affidamento del CED")
  })

  it.each([
    ['MIGRAZIONE A M365 E SERVIZI SAAS, LOTTO II', 'Migrazione a M365 e servizi SaaS, lotto II'],
    ['MASTERIZZAZIONE DI CD E DVD', 'Masterizzazione di CD e DVD'],
    ['SOFTWARE AS A SERVICE DI SACE S.P.A.', 'Software as a service di SACE S.p.A.'],
    [
      'PIATTAFORMA UNICA (PRUI) AI SENSI DEL D. LGS. N. 36',
      'Piattaforma unica (PRUI) ai sensi del d. lgs. n. 36',
    ],
    [
      'SERVIZI INFORMATICI DEL COMUNE DI LIMBIATE (MB)',
      'Servizi informatici del comune di Limbiate (MB)',
    ],
    ['Fornitura prodotti e servizi MONGODB', 'Fornitura prodotti e servizi MONGODB'],
  ])('writes %s in normal letters', (official, readable) => {
    expect(readableTitle(official)).toBe(readable)
  })

  it('keeps the capital letters of the buyer and its town', () => {
    expect(readableTitle('LICENZE PER LIGURIA DIGITALE', 'Liguria Digitale S.p.A. Genova')).toBe(
      'Licenze per Liguria Digitale',
    )
  })
})

describe('saysWhat', () => {
  it.each(['Aperta', 'PROCEDURA APERTA TELEMATICA', 'Lotto 1', 'Gara europea a procedura aperta'])(
    'is false for %s',
    (title) => expect(saysWhat(title)).toBe(false),
  )

  it.each(['Licenze software', 'Gara trasfusionale'])('is true for %s', (title) =>
    expect(saysWhat(title)).toBe(true),
  )
})

describe('withAccents', () => {
  it.each([
    ["Forli'", 'Forlì'],
    ["FERROVIENORD SOCIETA' PER AZIONI", 'FERROVIENORD SOCIETÀ PER AZIONI'],
    ["Universita' Ca' Foscari", "Università Ca' Foscari"],
    ["Servizio 'chiavi in mano'", "Servizio 'chiavi in mano'"],
    ["Analisi dell'offerta", "Analisi dell'offerta"],
  ])('%s', (typed, written) => {
    expect(withAccents(typed)).toBe(written)
  })
})

describe('properName', () => {
  it.each([
    ['ROMA', 'Roma'],
    ['priverno', 'Priverno'],
    ["REGGIO NELL'EMILIA", "Reggio nell'Emilia"],
    ["L'AQUILA", "L'Aquila"],
    ['Salsomaggiore Terme', 'Salsomaggiore Terme'],
    ['ASST DEGLI SPEDALI CIVILI DI BRESCIA', 'ASST degli Spedali Civili di Brescia'],
    ['FONDAZIONE IRCCS SAN GERARDO DEI TINTORI', 'Fondazione IRCCS San Gerardo dei Tintori'],
    ['ALFA S.R.L.', 'Alfa S.r.l.'],
    ['IN.VA. S.P.A.', 'IN.VA. S.p.A.'],
    ['CONSIP SPA', 'Consip SPA'],
    ['Cassa Depositi e Prestiti S.p.A.', 'Cassa Depositi e Prestiti S.p.A.'],
  ])('%s', (published, normal) => {
    expect(properName(published)).toBe(normal)
  })
})
