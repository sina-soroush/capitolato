const PREAMBLE = new RegExp(
  [
    /^(?:procedura|gara|appalto|bando|avviso|affidamento)\b.{0,220}?/,
    /\bper l['’]\s?(?:affidamento|appalto|acquisizione|aggiudicazione)\s+/,
    /(?:in (?:servizio|appalto|concessione)\s+)?/,
    /(?:d(?:i|el|ello|ella|ei|egli|elle)\s+|dell['’]\s?)/,
    /(?:un[ao]?\s+|un['’]\s?)?/,
  ]
    .map((part) => part.source)
    .join(''),
  'isu',
)

const SPELLING = new Map(
  `API ASL BIM CAD CED CIG CMS CRM CUP DNS ERP GDPR GIS GPS HW IA IBM ICT IoT IT ITSM LAN MS NAS
  PA PagoPA PC PEC PNRR RAM RFI RPA SAP SIEM SIT SPID SQL SUAP SW TLC UE UPS VDI VMware VPN WAN
  IaaS PaaS SaaS Consip Sogei Microsoft Oracle Cisco Europea Italia Abruzzo Basilicata Calabria
  Campania Lazio Liguria Lombardia Marche Molise Piemonte Puglia Sardegna Sicilia Toscana Umbria
  Veneto Roma Milano Torino Napoli Genova Bologna Firenze Bari Palermo Catania Venezia`
    .split(/\s+/)
    .map((word) => [word.toLowerCase(), word]),
)

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()

export function isShouting(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  const capitals = text.match(/\p{Lu}/gu) ?? []
  return capitals.length > letters.length * 0.7
}

const LINKING =
  /^(?:a|ai|al|alla|con|d|da|de|dei|degli|del|della|delle|dell|di|e|ed|in|l|la|nel|nell|per|sul|sull)$/i
const ACRONYM =
  /^(?:.{1,3}|ANAS|ANCI|ARIA|ASST|ATAC|CNIT|ENAC|ENAV|ENEA|INAF|INAIL|INFN|INGV|INPS|ISPRA|ISTAT|IVASS|SACE)$/i

/** Names of buyers and places: "COMUNE DI REGGIO NELL'EMILIA" as people write it. */
export function properName(name: string): string {
  if (!isShouting(name)) return name
  return name.replace(/\p{L}+/gu, (word, at: number) => {
    if (word.length < 4 && name[at + word.length] === '.') return word
    if (at > 0 && LINKING.test(word)) return word.toLowerCase()
    return ACRONYM.test(word) && !LINKING.test(word) ? word : capitalise(word)
  })
}

/**
 * Official titles often open with a line of law and are written in capitals. This keeps what is
 * being bought, in normal letters. The words of the city's name stay capitalised.
 */
export function readableTitle(title: string, city = ''): string {
  const text = title.replace(/\s+/g, ' ').trim()
  const subject = text.replace(PREAMBLE, '')
  const short = subject.length >= 15 ? subject : text
  const names = new Map(
    (city.match(/\p{L}{4,}/gu) ?? []).map((w) => [w.toLowerCase(), capitalise(w)]),
  )
  const calm = isShouting(short)
    ? short.replace(/[\p{L}\p{N}]+/gu, (word) => {
        if (/\p{N}/u.test(word) || /^[IVX]{2,}$/.test(word)) return word
        const lower = word.toLowerCase()
        return SPELLING.get(lower) ?? names.get(lower) ?? lower
      })
    : short
  return calm.charAt(0).toUpperCase() + calm.slice(1)
}
