import { useEffect, useRef, useState } from 'react'
import { type Filters, KINDS, type Overview } from '../api'
import { DAYS, MAX_VALUES } from '../filters'
import { money } from '../format'
import { useLanguage } from '../language'
import Blank from './Blank'

type Props = {
  filters: Filters
  overview?: Overview
  onChange: (changes: Partial<Filters>) => void
}

/** The search, written as a sentence with blanks to fill in. */
export default function Sentence({ filters, overview, onChange }: Props) {
  const { t, language } = useLanguage()
  const { form } = t

  const kinds = KINDS.filter((kind) => !overview || overview.kinds[kind] || kind === filters.kind)
  const regions = Object.entries(t.regions)
    .filter(([code]) => !overview || overview.regions[code] || code === filters.region)
    .toSorted(([, a], [, b]) => a.localeCompare(b, language))

  return (
    <form
      role="search"
      aria-label={form.label}
      onSubmit={(event) => event.preventDefault()}
      className="max-w-[40ch] text-[clamp(1.375rem,0.95rem+1.8vw,2.375rem)] leading-[1.5] font-medium text-pretty [font-stretch:92%]"
    >
      {form.lead}{' '}
      <Blank
        label={form.kind}
        value={filters.kind}
        options={[
          { value: '', text: form.anyKind },
          ...kinds.map((kind) => ({ value: kind, text: form.kinds[kind] })),
        ]}
        onChange={(kind) => onChange({ kind })}
      />{' '}
      <Blank
        label={form.region}
        value={filters.region}
        options={[
          { value: '', text: form.anyRegion },
          ...regions.map(([code, name]) => ({ value: code, text: form.inRegion(name) })),
        ]}
        onChange={(region) => onChange({ region })}
      />{' '}
      <Blank
        label={form.max}
        value={filters.max}
        options={[
          { value: '', text: form.anyValue },
          ...MAX_VALUES.map((max) => ({
            value: max,
            text: form.upTo(money(max, 'EUR', language)),
          })),
        ]}
        onChange={(max) => onChange({ max })}
      />{' '}
      <Blank
        label={form.days}
        value={filters.days}
        options={[
          { value: '', text: form.anyTime },
          ...DAYS.map((days) => ({ value: days, text: form.atLeast(Number(days)) })),
        ]}
        onChange={(days) => onChange({ days })}
      />{' '}
      {form.mention} <Words value={filters.q} onChange={(q) => onChange({ q })} />
    </form>
  )
}

function Words({ value, onChange }: { value: string; onChange: (words: string) => void }) {
  const { form } = useLanguage().t
  const [draft, setDraft] = useState(value)
  const sent = useRef(value)

  useEffect(() => {
    const words = draft.trim()
    if (words === sent.current) return
    const timer = setTimeout(() => {
      sent.current = words
      onChange(words)
    }, 350)
    return () => clearTimeout(timer)
    // Only typing starts the timer, not what happens to the other blanks.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  // The address can also change without typing, for example when the search is cleared.
  useEffect(() => {
    if (value === sent.current) return
    sent.current = value
    setDraft(value)
  }, [value])

  return (
    <span className="blank">
      <input
        type="search"
        enterKeyHint="search"
        aria-label={form.words}
        placeholder={form.anyWords}
        maxLength={200}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="field-sizing-content max-w-full min-w-[4ch] appearance-none bg-transparent outline-none placeholder:text-pencil placeholder:opacity-100 focus:placeholder:opacity-40"
      />
    </span>
  )
}
