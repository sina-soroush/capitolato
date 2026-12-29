import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { type Alert as Saved, ApiError, confirmAlert, getAlert, stopAlert } from '../api'
import { money } from '../format'
import { useLanguage } from '../language'

/** Where the links in the emails lead. */
export default function Alert() {
  const { t } = useLanguage()
  const { alert } = t
  const { id = '' } = useParams()
  const client = useQueryClient()
  const queryKey = ['alert', id]
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: ({ signal }) => getAlert(id, signal),
    retry: false,
  })
  const confirm = useMutation({
    mutationFn: () => confirmAlert(id),
    onSuccess: () => client.setQueryData(queryKey, { ...data, confirmed: true }),
  })
  const stop = useMutation({ mutationFn: () => stopAlert(id) })
  const missing = error instanceof ApiError && error.status < 500

  return (
    <section className="cols pb-16">
      <title>{`${alert.title} | Capitolato`}</title>
      <div className="col-start-2 px-4 pt-6 md:px-6 md:pt-10">
        <h1 className="text-2xl/8 font-bold [font-stretch:92%] md:text-4xl/11">{alert.title}</h1>
        {data && !stop.isSuccess && (
          <>
            <p className="mt-6">
              {alert.search}: <Search filters={data.filters} />
            </p>
            <p role="status" className="mt-2 max-w-[62ch]">
              {data.confirmed ? alert.on : alert.waiting}
            </p>
            {data.confirmed ? (
              <button type="button" onClick={() => stop.mutate()} className="link mt-4 min-h-11">
                {alert.stop}
              </button>
            ) : (
              <button
                type="button"
                disabled={confirm.isPending}
                onClick={() => confirm.mutate()}
                className="button mt-6 px-5 py-3"
              >
                {alert.confirm}
              </button>
            )}
          </>
        )}
        {stop.isSuccess && (
          <p role="status" className="mt-6">
            {alert.off}
          </p>
        )}
        {(error || confirm.isError || stop.isError) && (
          <p role="alert" className="mt-6 text-red">
            {missing ? alert.notFound : t.list.problem}
          </p>
        )}
        {error && !missing && (
          <button type="button" onClick={() => refetch()} className="link mt-2 min-h-11">
            {t.list.retry}
          </button>
        )}
        <p className="mt-8">
          <Link to="/" className="link inline-block py-2">
            {t.detail.back}
          </Link>
        </p>
      </div>
    </section>
  )
}

function Search({ filters }: { filters: Saved['filters'] }) {
  const { t, language } = useLanguage()
  const { form } = t
  const { q, kind, region, max_value, min_days } = filters
  const words = [
    kind ? form.kinds[kind] : form.anyKind,
    region ? form.inRegion(t.regions[region]) : form.anyRegion,
    max_value && form.upTo(money(max_value, 'EUR', language)),
    min_days > 0 && form.atLeast(min_days),
    q && `${form.mention} “${q}”`,
  ]
  return <strong>{words.filter(Boolean).join(' ')}</strong>
}
