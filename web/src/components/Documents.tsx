import { type DragEvent, useState } from 'react'
import { ApiError, type Finding, pageOf, type TenderDetail, TOPICS } from '../api'
import { isBusy, type useDocuments } from '../documents'
import { date, list } from '../format'
import { useLanguage } from '../language'

type Props = ReturnType<typeof useDocuments> & { tender: TenderDetail }

/** Upload a document and see what it asks for, with the page of every answer in the margin. */
export default function Documents({ tender, documents, upload, remove }: Props) {
  const { t, language } = useLanguage()
  const texts = t.documents
  const [over, setOver] = useState(false)

  const add = (file?: File) => file && !upload.isPending && upload.mutate(file)
  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    add(event.dataTransfer.files[0])
  }

  const refused = upload.error instanceof ApiError ? upload.error.status : 0
  const read = documents.filter((one) => one.status !== 'failed')
  const missing = TOPICS.filter(
    (topic) =>
      read.length > 0 &&
      read.every(({ findings }) => findings.some((one) => one.topic === topic && !one.answer)),
  )

  return (
    <section
      aria-labelledby="documents"
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={`border-t border-margin ${over ? 'bg-tint' : ''}`}
    >
      <div className="cols">
        <div className="col-start-2 px-4 py-8 md:px-6">
          <h2 id="documents" className="text-xl font-bold [font-stretch:92%]">
            {texts.title}
          </h2>
          {documents.length === 0 && <p className="mt-2 max-w-[62ch]">{texts.lead}</p>}

          <ul className="mt-3">
            {documents.map((document) => (
              <li key={document.id} className="flex flex-wrap items-center gap-x-4">
                <a
                  href={pageOf(document.id)}
                  target="_blank"
                  className="link min-w-0 flex-1 truncate py-2.5 md:flex-none"
                >
                  {document.name}
                </a>
                <span
                  role="status"
                  className={`max-md:order-1 max-md:basis-full ${document.status === 'failed' ? 'text-red' : 'text-soft'}`}
                >
                  {document.status === 'failed'
                    ? texts.problems[document.problem ?? 'broken']
                    : document.status === 'ready'
                      ? texts.ready(document.pages ?? 0)
                      : document.pages
                        ? texts.reading(document.findings.length, TOPICS.length)
                        : texts.waiting}
                </span>
                <button
                  type="button"
                  aria-label={texts.remove(document.name)}
                  onClick={() => remove(document.id)}
                  className="size-11 text-soft hover:text-ink"
                >
                  <svg viewBox="0 0 24 24" className="m-auto size-5" aria-hidden="true">
                    <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label
              className={`cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pencil ${documents.length ? 'link py-2.5' : 'button px-4 py-3'}`}
            >
              <input
                type="file"
                accept="application/pdf,.pdf"
                disabled={upload.isPending}
                onChange={(event) => {
                  add(event.target.files?.[0])
                  event.target.value = ''
                }}
                className="sr-only"
              />
              {upload.isPending ? texts.uploading : documents.length ? texts.another : texts.choose}
            </label>
            <span className="text-soft max-md:hidden">{texts.drop}</span>
          </div>
          {upload.isError && (
            <p role="alert" className="mt-3 text-red">
              {texts.refused[refused] ?? texts.refused.other}
            </p>
          )}
          <p className="mt-3 max-w-[62ch] text-sm text-soft">{texts.rules}</p>
        </div>
      </div>

      <ul>
        {TOPICS.flatMap((topic) =>
          read.flatMap((document) =>
            document.findings
              .filter((one) => one.topic === topic && one.answer)
              .map((finding) => (
                <Row
                  key={document.id + topic}
                  finding={finding}
                  document={document.id}
                  name={document.name}
                  named={documents.length > 1}
                  note={
                    topic === 'deadline' &&
                    document.other_deadline &&
                    texts.otherDeadline(
                      date(document.other_deadline, language),
                      date(tender.closes_at, language),
                    )
                  }
                />
              )),
          ),
        )}
      </ul>
      {missing.length > 0 && !documents.some(isBusy) && (
        <div className="cols border-t border-rule">
          <p className="col-start-2 max-w-[62ch] px-4 py-4 text-soft md:px-6">
            {texts.notFound(
              list(
                missing.map((topic) => texts.topics[topic].toLowerCase()),
                language,
              ),
            )}
          </p>
        </div>
      )}
    </section>
  )
}

type RowProps = {
  finding: Finding
  document: string
  name: string
  named: boolean
  note: string | null | false
}

function Row({ finding, document, name, named, note }: RowProps) {
  const texts = useLanguage().t.documents
  const { topic, answer, quote } = finding
  const page = finding.page ?? 1
  return (
    <li className="cols border-t border-rule">
      <a
        href={pageOf(document, page)}
        target="_blank"
        aria-label={texts.pageIn(page, name)}
        className="group px-2.5 py-4 text-xs/4 text-pencil md:px-5 md:text-sm/5"
      >
        <span className="numeral mb-1 block text-[1.875rem] md:text-[2.75rem]">{page}</span>
        <span className="underline underline-offset-4">{texts.page}</span>
      </a>
      <div className="px-4 py-4 md:px-6 xl:grid xl:grid-cols-2 xl:gap-x-10">
        <div>
          <h3 className="text-[0.9375rem]/5 text-soft">
            {texts.topics[topic]}
            {named && `, ${name}`}
          </h3>
          <p lang="it" className="mt-1 max-w-[62ch] text-[1.0625rem]/6 font-semibold text-pretty">
            {answer}
          </p>
          {note && <p className="mt-2 max-w-[62ch] text-[0.9375rem]/6 text-red">{note}</p>}
        </div>
        {quote ? (
          <blockquote
            lang="it"
            className="mt-2 line-clamp-6 max-w-[68ch] text-[0.9375rem]/6 text-soft xl:mt-6 xl:self-start"
          >
            {quote}
          </blockquote>
        ) : (
          <p className="mt-2 max-w-[62ch] text-[0.9375rem]/6 text-red xl:mt-6">{texts.unproven}</p>
        )}
      </div>
    </li>
  )
}
