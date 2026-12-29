import saved from './saved/notices.json' with { type: 'json' }

export type RawNotice = Record<string, unknown>

/** What TED answered on 29 December 2026, without the links to other languages. */
export const page = saved
export const notices = saved.notices as RawNotice[]

export function notice(number: string, changes: RawNotice = {}): RawNotice {
  const found = notices.find((one) => one['publication-number'] === number)
  if (!found) throw new Error(`There is no saved notice ${number}`)
  return { ...found, ...changes }
}
