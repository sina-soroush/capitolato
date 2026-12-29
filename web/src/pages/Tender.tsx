import { useQuery } from '@tanstack/react-query'
import { type ReactNode, useEffect } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ApiError, getOverview, getTender, type TenderDetail } from '../api'
import ClosingDay from '../components/ClosingDay'
import Conversation from '../components/Conversation'
import Documents from '../components/Documents'
import { withCity } from '../components/TenderRow'
import { useDocuments } from '../documents'
import { date, money, time } from '../format'
import { useLanguage } from '../language'

export default function Tender() {
  const { t } = useLanguage()
  const { id = '' } = useParams()
  const search: string = useLocation().state?.search ?? ''
  const { data, error, refetch } = useQuery({
    queryKey: ['tender', id],
    queryFn: ({ signal }) => getTender(id, signal),
    retry: (count, problem) => !(problem instanceof ApiError) && count < 1,
  })
  const missing = error instanceof ApiError && error.status < 500

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [id])

  return (
    <>
      <title>{`${data?.title ?? t.title} | Capitolato`}</title>
      <div className="cols">
        <p className="col-start-2 px-4 pt-6 md:px-6 md:pt-10">
          <Link to={{ pathname: '/', search }} className="link inline-block py-2">
            {t.detail.back}
          </Link>
        </p>
      </div>
      {data && <Sheet key={data.id} tender={data} />}
      {error && (
        <div className="cols">
          <div className="col-start-2 grid justify-items-start gap-4 px-4 py-8 md:px-6">
            <p role="alert">{missing ? t.detail.notFound : t.detail.problem}</p>
            {!missing && (
              <button type="button" onClick={() => refetch()} className="link min-h-11">
                {t.list.retry}
              </button>
            )}
          </div>
        </div>
      )}
      {!data && !error && (
        <p role="status" className="cols">
          <span className="col-start-2 px-4 py-8 md:px-6">{t.list.loading}</span>
        </p>
      )}
    </>
  )
}

function Sheet({ tender }: { tender: TenderDetail }) {
  const { t, language } = useLanguage()
  const { detail } = t
  const { title, official_title, description, lots, value, currency } = tender
  const documents = useDocuments(tender.id)
  const { data: overview } = useQuery({
    queryKey: ['overview'],
    queryFn: ({ signal }) => getOverview(signal),
  })

  return (
    <article className="pb-16">
      <div className="cols pb-10 md:grid-rows-[auto_1fr]">
        <div className="px-2.5 pt-5 md:row-span-2 md:px-5">
          <h2 className="sr-only">{detail.closes}</h2>
          <ClosingDay moment={tender.closes_at} />
          <p className="text-xs/4 md:text-sm/5 xl:mt-1 xl:text-base/6">
            {detail.at(time(tender.closes_at, language))}
          </p>
        </div>

        <header className="px-4 pt-4 md:px-6">
          <h1
            className={`font-bold text-pretty [font-stretch:92%] ${title.length > 110 ? 'max-w-[48ch] text-xl/7 md:text-2xl/8' : 'max-w-[32ch] text-2xl/8 md:text-4xl/11'}`}
          >
            {title}
          </h1>
          <p className="mt-3 text-lg text-soft">{withCity(tender.buyer, tender.city)}</p>
        </header>

        <div className="col-start-2 px-4 pt-6 md:col-start-3 md:row-span-2 md:row-start-1 md:px-5 md:pt-5">
          <p className="text-2xl font-bold tabular-nums [font-stretch:80%]">
            {value ? money(value, currency, language) : t.list.noValue}
          </p>
          {value && <p className="mt-1 text-sm text-soft">{detail.value}</p>}
          <ul className="mt-5 grid justify-items-start gap-4">
            {tender.documents_url ? (
              <li>
                <a href={tender.documents_url} className="button block px-4 py-3">
                  {detail.documents}
                </a>
              </li>
            ) : (
              <li className="text-sm">{detail.noDocuments}</li>
            )}
            {tender.submission_url && tender.submission_url !== tender.documents_url && (
              <li>
                <a href={tender.submission_url} className="link">
                  {detail.submission}
                </a>
              </li>
            )}
            <li>
              <a href={tender.ted_url} className="link">
                {detail.ted}
              </a>
            </li>
          </ul>
        </div>

        {description && (
          <div className="col-start-2 px-4 pt-8 md:px-6">
            <h2 className="mb-3 font-bold">{detail.description}</h2>
            <p className="max-w-[68ch] leading-relaxed">{description}</p>
          </div>
        )}
      </div>

      {overview?.assistant && (
        <>
          <Documents tender={tender} {...documents} />
          <section aria-labelledby="ask" className="cols border-t border-margin">
            <div className="col-start-2 px-4 py-8 md:px-6">
              <h2 id="ask" className="mb-4 text-xl font-bold [font-stretch:92%]">
                {t.ask.titleHere}
              </h2>
              <Conversation
                tender={tender.id}
                documents={documents.documents.map(({ id }) => id)}
                examples={
                  documents.documents.length ? t.ask.questionsDocument : t.ask.questionsHere
                }
              />
            </div>
          </section>
        </>
      )}

      <div className="cols border-t border-margin">
        <div className="col-start-2 px-4 md:px-6">
          {lots.length > 1 && (
            <Part title={detail.lots}>
              <ol className="border-b border-rule">
                {lots.map((lot) => (
                  <li
                    key={lot.number}
                    className="grid gap-x-6 gap-y-1 border-t border-rule py-3 lg:grid-cols-[4rem_minmax(0,1fr)_auto]"
                  >
                    <p className="text-soft">{detail.lot(lot.number)}</p>
                    <p className="max-w-[60ch]">{lot.title}</p>
                    <p className="tabular-nums lg:text-right">
                      {lot.value && money(lot.value, currency, language)}
                      {lot.deadline && lot.deadline !== tender.closes_at && (
                        <span className="block text-sm text-soft">
                          {date(lot.deadline, language)}
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ol>
            </Part>
          )}

          <Part title={detail.facts}>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2">
              <Fact name={detail.kind}>{t.kinds[tender.kind]}</Fact>
              <Fact name={detail.place}>
                {tender.regions.map((code) => t.regions[code] ?? code).join(', ') ||
                  detail.placeUnknown}
              </Fact>
              {tender.procedure && (
                <Fact name={detail.procedure}>
                  {detail.procedures[tender.procedure] ?? tender.procedure}
                </Fact>
              )}
              <Fact name={detail.published}>{date(tender.published_on, language)}</Fact>
              <Fact name={detail.notice}>{tender.publication_number}</Fact>
              <Fact name={detail.cpv}>{tender.cpv_codes.join(', ')}</Fact>
            </dl>
          </Part>

          {![title, description].some((one) => letters(one) === letters(official_title)) && (
            <Part title={detail.official}>
              <p lang="it" className="max-w-[68ch] text-[0.9375rem] leading-relaxed text-soft">
                {official_title}
              </p>
            </Part>
          )}
        </div>
      </div>
    </article>
  )
}

const letters = (text: string | null) => text?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-3 font-bold">{title}</h2>
      {children}
    </section>
  )
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-soft">{name}</dt>
      <dd>{children}</dd>
    </>
  )
}
