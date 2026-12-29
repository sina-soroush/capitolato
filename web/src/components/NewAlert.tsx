import { useMutation } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { ApiError, createAlert, type Filters } from '../api'
import { useLanguage } from '../language'

/** Asks for an address to send new tenders to, for the search on the screen. */
export default function NewAlert({ filters }: { filters: Filters }) {
  const { t, language } = useLanguage()
  const { alert } = t
  const [email, setEmail] = useState('')
  const create = useMutation({ mutationFn: () => createAlert(email, language, filters) })
  const status = create.error instanceof ApiError ? create.error.status : 0

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate()
  }

  if (create.isSuccess) {
    return (
      <p role="status" className="mt-3 max-w-[62ch]">
        {alert.sent(email)}
      </p>
    )
  }
  return (
    <form onSubmit={submit} className="mt-3 max-w-[42rem]">
      <p>{alert.lead}</p>
      <div className="mt-2 flex items-end gap-3">
        <input
          type="email"
          autoComplete="email"
          required
          autoFocus
          aria-label={alert.email}
          placeholder={alert.email}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="field h-12 min-w-0 flex-1 text-lg"
        />
        <button type="submit" disabled={create.isPending} className="button h-12 px-5">
          {alert.button}
        </button>
      </div>
      {create.isError && (
        <p role="alert" className="mt-3 text-red">
          {status === 422 ? alert.invalid : status === 429 ? alert.tooMany : alert.problem}
        </p>
      )}
    </form>
  )
}
