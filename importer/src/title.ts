// An official title is often a reference, the kind of procedure and a line of law, and only then
// the subject: "ID 7948 - Procedura ristretta ai sensi dell'art. 72 … per l'affidamento dei …"

const opening = (...parts: string[]) => new RegExp(`^${parts.join('')}`, 'i')
const { raw } = String

const AWARD = 'affidamento|appalto|acquisizione|acquisto|aggiudicazione'
const SUBJECT =
  'fornitur[ae]|servizio?|realizzazione|gestione|progettazione|sviluppo|manutenzione|noleggio'
const OF_THE = raw`\bde(?:l|ll|llo|lla|i|gli|lle)\b`

const REFERENCE = opening(
  raw`(?:(?:(?:id|gara|appalto|sua|dgacq|n\.)\s+)+[\w./-]*\d[\w./-]*`,
  raw`|(?=(?:[\w./-]*?\d){4})[\w./-]+)`,
  raw`\s*(?:[-–:]\s*|\s(?=affidamento|procedura|gara))`,
)
const PROCEDURE = opening(
  raw`(?:procedura|gara|bando|avviso)\b.{0,300}?\b(?:per|avente ad oggetto)\s+`,
  raw`(?:l['’]\s?|(?:la|il|lo|i|gli|le)\s+)?(?=(?:${AWARD}|${SUBJECT})\b)`,
)
const AWARD_OF = opening(
  raw`(?:${AWARD})(?:\s+(?:in\s+\w+|integrato|tramite accordo quadro))?`,
  raw`(?:,?\s(?:mediante|con|ai sensi|ex)\b.{0,200}?,)?`,
  raw`\s+(?:d(?:i|el|ello|ella|ei|egli|elle)\s+|dell['’]\s?|relativo a(?:l|lla|llo|lle|i|gli)\s+)`,
  raw`(?:un[ao]?\s+|un['’]\s?)?`,
)
/** In "affidamento del noleggio e della manutenzione" the second part needs the first word. */
const NEEDS_AWARD = opening(raw`(?:(?!${OF_THE}).)*?(?:,|\s(?:e|ed|nonché))\s+${OF_THE}`)

const ONLY_PROCEDURE =
  /^(?:(?:procedura|gara|appalto|bando|lotto|unico|aperta|ristretta|negoziata|telematica|europea|comunitaria|sopra|soglia|di|a)\b|[^\p{L}])+$/iu

const spelled = (words: string) =>
  words.split(/\s+/).map((word): [string, string] => [word.toLowerCase(), word])

const SPELLING = new Map(
  spelled(`ANAC ANAS ANCI ARIA ASST ATAC AUSL CINECA CNIT CRUI ENAC ENAV ENEA ESTAR INAF INAIL INFN
  INGV INPS IRCCS ISPRA ISTAT IVASS SACE SUAP PagoPA PNRR SPID SIEM SCADA ITSM IaaS PaaS SaaS IoT
  S.p.A. S.r.l. San Santa Sant Rio Val Po Adobe Atlassian Azure Checkpoint Cisco Citrix Consip
  Fortinet Google Linux Microsoft MongoDB Oracle Salesforce Sogei Tableau VMware Windows Zucchetti
  Italia Abruzzo Basilicata Calabria Campania Lazio Liguria Lombardia Marche Molise Piemonte Puglia
  Sardegna Sicilia Toscana Umbria Veneto Roma Milano Torino Napoli Genova Bologna Firenze Bari
  Palermo Catania Venezia`),
)
const LINKING = new Set(
  `a ai al alla con d da dal dalla de dei degli del della delle dell di e ed in l la le lo nel nella
  nell per su sul sulla sull`.split(/\s+/),
)
const SHORT_WORDS = new Set([
  ...LINKING,
  ...`all and app art as bus by che chi col cui due end è ex for fra gas gli hub i il kit lab n ne
  nei non o od of on or ore più sei set si sia sua sue sui suo the to tra tre un una uno uso via
  web`.split(/\s+/),
])

const capitalised = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()

/** CUP, M365, IV: letters that nobody would write in lower case. */
function isCode(word: string): boolean {
  if (/\p{N}/u.test(word) || /^[IVX]{2,}$/.test(word)) return true
  return !SHORT_WORDS.has(word.toLowerCase()) && (word.length < 4 || !/[aeiouy]/i.test(word))
}

export function isShouting(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  const capitals = text.match(/\p{Lu}/gu) ?? []
  return capitals.length > letters.length * 0.7
}

/** Also takes "S.P.A." and "D.LGS." as one word. */
const eachWord = (text: string, write: (word: string, at: number) => string) =>
  text.replace(/(?:\p{L}+\.){2,}|[\p{L}\p{N}]+/gu, write)

/** "Forli'" and "modalita'" are typed on a keyboard without accents. "Ca' Foscari" is not. */
export function withAccents(text: string): string {
  if (/(?:^|[\s(])['‘]/.test(text)) return text
  return text.replace(/(?<=\p{L}{2}[aeiou])['’](?!\p{L})/giu, '\u0300').normalize('NFC')
}

/** Names of buyers and places: "COMUNE DI REGGIO NELL'EMILIA" as people write it. */
export function properName(name: string): string {
  if (!isShouting(name) && name !== name.toLowerCase()) return name
  return eachWord(name, (word, at) => {
    const lower = word.toLowerCase()
    if (at > 0 && LINKING.has(lower)) return lower
    return SPELLING.get(lower) ?? (isCode(word) || word.includes('.') ? word : capitalised(word))
  })
}

/** What is being bought, in normal letters. Words from the given names keep their capitals. */
export function readableTitle(title: string, names = ''): string {
  let subject = title
  while (REFERENCE.test(subject)) subject = subject.replace(REFERENCE, '')
  subject = subject.replace(PROCEDURE, '')
  const bought = subject.replace(AWARD_OF, '')
  if (!NEEDS_AWARD.test(bought)) subject = bought
  if (subject.length < 15) subject = title

  return (isShouting(subject) ? inNormalLetters(subject, names) : subject)
    .replace(/^["“«]\s*([^"”»]+?)\s*(?:["”»]|$)/, '$1')
    .replace(/(?<=\p{L}{4}|\))\.$/u, '')
    .replace(/\p{L}/u, (letter) => letter.toUpperCase())
}

function inNormalLetters(text: string, names: string): string {
  const known = new Map([
    ...spelled(names.match(/\p{Lu}\p{L}{3,}/gu)?.join(' ') ?? ''),
    ...SPELLING,
  ])
  return eachWord(text, (word, at) => {
    const lower = word.toLowerCase()
    const [before, after] = [text.slice(0, at), text.slice(at + word.length)]
    if (/\bcomune di (?:san |santa |sant['’])?$/i.test(before)) return capitalised(word)
    if (word.length < 6 && before.endsWith('(') && after.startsWith(')')) return word
    if (word.includes('.') || /^\.\s/.test(after)) return known.get(lower) ?? lower
    return known.get(lower) ?? (isCode(word) ? word : lower)
  })
}

/** "Procedura aperta telematica" says how, not what. */
export const saysWhat = (title: string) => !ONLY_PROCEDURE.test(title)
