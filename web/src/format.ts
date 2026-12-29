import type { Language } from './text'

const LOCALE: Record<Language, string> = { it: 'it-IT', en: 'en-GB' }
// Deadlines are Italian time, wherever the reader is.
const ZONE = 'Europe/Rome'
const DAY = 86_400_000

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE })

/** "2027-01-15" */
export const dayOf = (moment: string | Date) => isoDay.format(new Date(moment))

export const daysUntil = (moment: string, now = new Date()) =>
  (Date.parse(dayOf(moment)) - Date.parse(dayOf(now))) / DAY

export function date(
  moment: string,
  language: Language,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' },
) {
  return new Intl.DateTimeFormat(LOCALE[language], { timeZone: ZONE, ...options }).format(
    new Date(moment),
  )
}

export const time = (moment: string, language: Language) =>
  date(moment, language, { hour: '2-digit', minute: '2-digit' })

/** "today", "tomorrow", "in 2 days" */
export const inDays = (days: number, language: Language) =>
  new Intl.RelativeTimeFormat(LOCALE[language], { numeric: days < 2 ? 'auto' : 'always' }).format(
    days,
    'day',
  )

export const number = (value: number, language: Language) =>
  new Intl.NumberFormat(LOCALE[language]).format(value)

export function money(value: string | number, currency: string | null, language: Language) {
  return new Intl.NumberFormat(LOCALE[language], {
    style: 'currency',
    currency: currency ?? 'EUR',
    maximumFractionDigits: 0,
  }).format(Number(value))
}

/** "one, two and three" */
export const list = (items: string[], language: Language) =>
  new Intl.ListFormat(LOCALE[language]).format(items)
