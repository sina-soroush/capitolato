import { type FormEvent, type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { pageOf, type Source } from '../api'
import { type Exchange, useConversation } from '../conversation'
import { number } from '../format'
import { useLanguage } from '../language'

const CITED = /\s*(\[\d+(?:\s*,\s*\d+)*\])/

type Props = { tender?: string; documents?: string[]; examples: string[] }

export default function Conversation({ tender, documents, examples }: Props) {
  const { ask } = useLanguage().t
  const { exchanges, put, busy } = useConversation(tender, documents)
  const [draft, setDraft] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const question = draft.trim()
    if (question.length < 2 || busy) return
    setDraft('')
    put(question)
  }

  return (
    <>
      <div aria-live="polite" aria-busy={busy}>
        {exchanges.map((exchange, index) => (
          <Answer key={index} exchange={exchange} />
        ))}
      </div>
      <form onSubmit={submit} className="mt-4 flex max-w-[68ch] items-end gap-3">
        <input
          type="text"
          enterKeyHint="send"
          autoComplete="off"
          aria-label={ask.label}
          placeholder={ask.label}
          maxLength={500}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="field h-12 min-w-0 flex-1 text-lg"
        />
        <button type="submit" disabled={busy} className="button h-12 px-5">
          {ask.button}
        </button>
      </form>
      {exchanges.length === 0 && (
        <div className="mt-5 text-[0.9375rem]">
          <p className="text-soft">{ask.examples}</p>
          <ul>
            {examples.map((question) => (
              <li key={question}>
                <button type="button" onClick={() => put(question)} className="link min-h-11">
                  {question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-4 text-sm text-soft">
        {ask.note}{' '}
        <Link to="/quality" className="link">
          {ask.howOften}
        </Link>
      </p>
    </>
  )
}

function Answer({ exchange }: { exchange: Exchange }) {
  const { t, language } = useLanguage()
  const { ask } = t
  const { question, answer, sources, tool, state } = exchange
  const cited = inOrder(answer, sources)
  return (
    <article className="mb-8 max-w-[68ch] border-b border-rule pb-6">
      <h3 className="font-bold">{question}</h3>
      {answer && (
        <p className="mt-2 leading-relaxed whitespace-pre-line">
          <Cited text={answer} sources={cited} />
        </p>
      )}
      {state === 'busy' && !answer && (
        <p className="mt-2 text-soft">{tool ? ask.looking[tool] : ask.writing}</p>
      )}
      {(state === 'problem' || state === 'tooMany') && (
        <p role="alert" className="mt-2 text-red">
          {ask[state]}
        </p>
      )}
      {state === 'done' &&
        (cited.length > 0 ? (
          <ol aria-label={ask.sources} className="mt-3 text-[0.9375rem]/6 text-soft">
            {cited.map((source, index) => (
              <li key={source.number} className="flex gap-2">
                <span className="w-4 shrink-0 text-right tabular-nums">{index + 1}</span>
                <SourceLink source={source}>
                  {source.kind === 'search'
                    ? ask.found(number(source.total, language))
                    : source.kind === 'tender'
                      ? source.title
                      : t.documents.pageIn(source.page, source.name)}
                </SourceLink>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-[0.9375rem] text-red">{ask.noSource}</p>
        ))}
    </article>
  )
}

/** The text with small numbers that lead to the sources. */
function Cited({ text, sources }: { text: string; sources: Source[] }) {
  return text
    .replaceAll('**', '')
    .split(CITED)
    .map((part, index) =>
      index % 2 === 0
        ? part
        : numbersIn(part).map((cited) => {
            const place = sources.findIndex((source) => source.number === cited)
            if (place < 0) return null
            return (
              <sup key={`${index} ${cited}`} className="ml-0.5 text-[0.7em]">
                <SourceLink source={sources[place]}>{place + 1}</SourceLink>
              </sup>
            )
          }),
    )
}

function SourceLink({ source, children }: { source: Source; children: ReactNode }) {
  if (source.kind === 'page') {
    return (
      <a href={pageOf(source.document, source.page)} target="_blank" className="link">
        {children}
      </a>
    )
  }
  const address = source.kind === 'tender' ? `/tender/${source.id}` : source.address
  if (!address) return children
  return (
    <Link to={address} className="link">
      {children}
    </Link>
  )
}

const numbersIn = (cited: string) => (cited.match(/\d+/g) ?? []).map(Number)

/** The sources in the order in which the answer names them. */
function inOrder(answer: string, sources: Source[]): Source[] {
  const numbers = answer.split(CITED).flatMap((part, index) => (index % 2 ? numbersIn(part) : []))
  return [...new Set(numbers)].flatMap((n) => sources.find((source) => source.number === n) ?? [])
}
