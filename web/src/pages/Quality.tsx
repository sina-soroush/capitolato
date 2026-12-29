import { useQuery } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { type Evaluation, getEvaluation } from '../api'
import { date, list } from '../format'
import { useLanguage } from '../language'

/** What the last evaluation measured, with every question and answer. */
export default function Quality() {
  const { t } = useLanguage()
  const { data, isError } = useQuery({
    queryKey: ['evaluation'],
    queryFn: ({ signal }) => getEvaluation(signal),
    retry: false,
  })
  return (
    <>
      <title>{`${t.quality.title} | Capitolato`}</title>
      <div className="cols">
        <div className="col-start-2 px-4 pt-6 pb-10 md:px-6 md:pt-10">
          <Link to="/" className="link inline-block py-2">
            {t.detail.back}
          </Link>
          <h1 className="mt-4 text-2xl/8 font-bold [font-stretch:92%] md:text-4xl/11">
            {t.quality.title}
          </h1>
          {data && <Lead evaluation={data} />}
          {isError && <p className="mt-4">{t.quality.none}</p>}
        </div>
      </div>
      {data && <Results evaluation={data} />}
    </>
  )
}

function Lead({ evaluation }: { evaluation: Evaluation }) {
  const { t, language } = useLanguage()
  const { model, date: day, tenders } = evaluation.questions
  const documents = new Set(evaluation.topics.answers.map((one) => one.document)).size
  return (
    <p className="mt-4 max-w-[62ch]">
      {t.quality.lead(model, date(day, language), tenders, documents)}
    </p>
  )
}

type Checked = { held_out: boolean }
const isHeldOut = (one: Checked) => one.held_out

function Results({ evaluation }: { evaluation: Evaluation }) {
  const { t, language } = useLanguage()
  const { quality } = t
  const [onlyWrong, setOnlyWrong] = useState(false)
  const { queries, found } = evaluation.search
  const searches = (way: keyof typeof found) => Math.round(found[way].among_five * queries)
  const questions = evaluation.questions.answers
  const topics = evaluation.topics.answers
  const rightQuestions = questions.filter((one) => one.right)
  const rightTopics = topics.filter((one) => one.verdict === 'right')

  const abouts = Object.entries(quality.about).map(([about, name]) => {
    const some = questions.filter((one) => one.about === about)
    return `${quality.part(some.filter((one) => one.right).length, some.length)} ${name}`
  })
  const verdicts = Object.entries(quality.verdicts).map(
    ([verdict, name]) => `${topics.filter((one) => one.verdict === verdict).length} ${name}`,
  )
  const heldOut = (right: Checked[], all: Checked[]) =>
    quality.heldOut(right.filter(isHeldOut).length, all.filter(isHeldOut).length)

  return (
    <>
      <dl className="border-b border-margin">
        <Figure
          value={rightQuestions.length}
          of={quality.of(questions.length)}
          name={quality.questions}
        >
          {list(abouts, language)}. {heldOut(rightQuestions, questions)}
        </Figure>
        <Figure value={rightTopics.length} of={quality.of(topics.length)} name={quality.topics}>
          {list(verdicts, language)}. {heldOut(rightTopics, topics)}
        </Figure>
        <Figure value={searches('both')} of={quality.of(queries)} name={quality.search}>
          {quality.searchWays(searches('words'), searches('meaning'))}
        </Figure>
      </dl>

      <div className="cols">
        <label className="col-start-2 flex min-h-11 items-center gap-3 px-4 pt-8 md:px-6">
          <input
            type="checkbox"
            checked={onlyWrong}
            onChange={(event) => setOnlyWrong(event.target.checked)}
            className="size-5 accent-pencil"
          />
          {quality.onlyWrong}
        </label>
      </div>

      <List title={quality.allQuestions}>
        {questions
          .filter((one) => !onlyWrong || !one.right)
          .map((one) => (
            <Row
              key={`${one.document} ${one.question}`}
              title={one.question}
              document={one.document}
              answer={one.answer}
              expected={one.expected}
              right={one.right}
            />
          ))}
      </List>
      <List title={quality.allTopics}>
        {topics
          .filter((one) => !onlyWrong || one.verdict !== 'right')
          .map((one) => (
            <Row
              key={`${one.document} ${one.topic}`}
              title={t.documents.topics[one.topic]}
              document={one.document}
              answer={one.answer}
              expected={one.expected}
              right={one.verdict === 'right'}
            />
          ))}
      </List>
    </>
  )
}

type FigureProps = { value: ReactNode; of: string; name: string; children: ReactNode }

function Figure({ value, of, name, children }: FigureProps) {
  return (
    <div className="cols border-t border-margin">
      <dd className="px-2.5 py-5 text-xs/4 md:px-5 md:text-sm/5">
        <span className="numeral mb-2 block text-[1.875rem] md:text-[3.5rem] xl:text-[4.5rem]">
          {value}
        </span>
        {of}
      </dd>
      <dt className="order-last px-4 py-5 md:px-6">
        <span className="block max-w-[40ch] text-lg/6 font-bold text-pretty">{name}</span>
        <span className="mt-2 block max-w-[62ch] text-[0.9375rem]/6 text-soft">{children}</span>
      </dt>
    </div>
  )
}

function List({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pb-8">
      <div className="cols">
        <h2 className="col-start-2 px-4 pt-6 pb-4 text-xl font-bold [font-stretch:92%] md:px-6">
          {title}
        </h2>
      </div>
      <ul className="border-b border-rule">{children}</ul>
    </section>
  )
}

/** Without bold text and the numbers of the sources, which lead nowhere here. */
const readable = (answer: string) => answer.replaceAll('**', '').replace(/\s*\[[\d, ]+\]/g, '')

type RowProps = {
  title: string
  document: string | null
  answer: string | null
  expected: string | null
  right: boolean
}

function Row({ title, document, answer, expected, right }: RowProps) {
  const { quality } = useLanguage().t
  return (
    <li className="cols border-t border-rule">
      <p
        className={`px-2.5 py-4 text-xs/6 font-semibold md:px-5 md:text-base/6 ${right ? 'text-soft' : 'text-red'}`}
      >
        {right ? quality.right : quality.wrong}
      </p>
      <div className="px-4 py-4 md:px-6">
        <h3 className="max-w-[62ch] font-semibold">{title}</h3>
        <p className="mt-1 max-w-[68ch] whitespace-pre-line text-[0.9375rem]/6">
          {answer ? readable(answer) : quality.noAnswer}
        </p>
        {!right && (
          <p className="mt-1 max-w-[68ch] text-[0.9375rem]/6 text-soft">
            {quality.expected} {expected ?? quality.nothing}
          </p>
        )}
      </div>
      {document && (
        <p className="col-start-2 truncate px-4 pb-4 text-sm/6 text-soft md:col-start-3 md:px-5 md:py-4">
          {document}
        </p>
      )}
    </li>
  )
}
