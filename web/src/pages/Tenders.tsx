import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { getOverview, getTenders, PAGE_SIZE, type Tender } from '../api'
import ClosingDay from '../components/ClosingDay'
import NewAlert from '../components/NewAlert'
import Sentence from '../components/Sentence'
import TenderRow from '../components/TenderRow'
import { useFilters } from '../filters'
import { date, dayOf, number } from '../format'
import { useLanguage } from '../language'

export default function Tenders() {
  const { t, language } = useLanguage()
  const { filters, change, active } = useFilters()
  const [alerting, setAlerting] = useState(false)

  const overview = useQuery({
    queryKey: ['overview'],
    queryFn: ({ signal }) => getOverview(signal),
  })
  const tenders = useInfiniteQuery({
    queryKey: ['tenders', filters],
    queryFn: ({ pageParam, signal }) => getTenders(filters, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: ({ total }, pages) =>
      pages.length * PAGE_SIZE < total ? pages.length * PAGE_SIZE : null,
    placeholderData: keepPreviousData,
  })

  const page = tenders.data?.pages[0]
  const updatedAt = overview.data?.updated_at
  const rows = tenders.data?.pages.flatMap((one) => one.tenders) ?? []

  return (
    <>
      <title>{`${t.title} | Capitolato`}</title>
      <section className="cols">
        <div className="col-start-2 px-4 pt-6 pb-8 md:px-6 md:pt-10 md:pb-12">
          <h1 className="sr-only">{t.title}</h1>
          <Sentence filters={filters} overview={overview.data} onChange={change} />
          <div className="mt-6 flex min-h-11 flex-wrap items-center gap-x-6 text-[0.9375rem]">
            <p role="status">
              {page && (active ? t.list.found : t.list.open)(number(page.total, language))}
              {tenders.isPending && t.list.loading}
            </p>
            {active && (
              <button
                type="button"
                onClick={() => change({ q: '', kind: '', region: '', max: '', days: '' })}
                className="link min-h-11"
              >
                {t.form.clear}
              </button>
            )}
            {updatedAt && (
              <p className="text-soft">
                {t.list.updated(
                  date(updatedAt, language, {
                    day: 'numeric',
                    month: 'long',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                )}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-x-6 text-[0.9375rem]">
            {overview.data?.alerts && (
              <button
                type="button"
                aria-expanded={alerting}
                onClick={() => setAlerting(!alerting)}
                className="link min-h-11"
              >
                {t.alert.link}
              </button>
            )}
            {overview.data?.assistant && (
              <Link to="/ask" className="link min-h-11 content-center">
                {t.ask.link}
              </Link>
            )}
          </div>
          {alerting && <NewAlert key={JSON.stringify(filters)} filters={filters} />}
        </div>
      </section>

      <div
        className={`transition-opacity duration-150 ${tenders.isPlaceholderData ? 'opacity-50' : ''}`}
      >
        {byDay(rows).map(([day, list]) => (
          <section key={day} aria-labelledby={`day-${day}`} className="border-t border-margin">
            <div className="grid grid-cols-[var(--left)_minmax(0,1fr)]">
              <h2
                id={`day-${day}`}
                className="sticky top-0 self-start px-2.5 py-4 font-normal md:px-5 md:pb-6"
              >
                <ClosingDay moment={list[0].closes_at} />
              </h2>
              <ol>
                {list.map((tender) => (
                  <TenderRow key={tender.id} tender={tender} />
                ))}
              </ol>
            </div>
          </section>
        ))}
      </div>

      <section className="cols border-t border-margin">
        <div className="col-start-2 grid justify-items-start gap-2 px-4 py-6 md:px-6">
          {tenders.isError && (
            <>
              <p role="alert">{t.list.problem}</p>
              <button type="button" onClick={() => tenders.refetch()} className="link min-h-11">
                {t.list.retry}
              </button>
            </>
          )}
          {page?.total === 0 && <p>{active ? t.list.nothing : t.list.nothingYet}</p>}
          {page && page.without_value > 0 && (
            <>
              <p>{t.list.withoutValue(page.without_value)}</p>
              <button type="button" onClick={() => change({ max: '' })} className="link min-h-11">
                {t.list.anyValue}
              </button>
            </>
          )}
          {tenders.hasNextPage && (
            <button
              type="button"
              disabled={tenders.isFetchingNextPage}
              onClick={() => tenders.fetchNextPage()}
              className="link min-h-11"
            >
              {tenders.isFetchingNextPage ? t.list.loading : t.list.more}
            </button>
          )}
        </div>
      </section>
    </>
  )
}

function byDay(tenders: Tender[]): [string, Tender[]][] {
  return [...Map.groupBy(tenders, (tender) => dayOf(tender.closes_at))]
}
