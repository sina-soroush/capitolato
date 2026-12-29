import { expect, it, vi } from 'vitest'
import { openNotices } from '../src/ted.ts'
import { page } from './saved.ts'

type Answer = Response | Error

/** Stands in for TED: gives one answer after the other and remembers what it was asked. */
function fakeTed(...answers: Answer[]) {
  const asked: Record<string, unknown>[] = []
  const wait = vi.fn(async () => {})
  const fetch = vi.fn(async (_url: unknown, options?: RequestInit) => {
    asked.push(JSON.parse(String(options?.body)))
    const answer = answers.shift()
    if (!answer) throw new Error('TED was asked once too often')
    if (answer instanceof Error) throw answer
    return answer
  }) as unknown as typeof globalThis.fetch
  return { asked, wait, options: { fetch, wait } }
}

const json = (body: unknown, status = 200) => Response.json(body, { status })
const part = (notices: unknown[], token: string) =>
  json({ notices, totalNoticeCount: 6, iterationNextToken: token, timedOut: false })

it('gets everything in one page when it fits', async () => {
  const ted = fakeTed(json(page))

  expect(await openNotices(ted.options)).toHaveLength(6)
  expect(ted.asked[0]).toMatchObject({ limit: 250, paginationMode: 'ITERATION' })
  expect(ted.asked[0]?.query).toContain('buyer-country IN (ITA)')
})

it('follows the token from page to page', async () => {
  const ted = fakeTed(part(page.notices.slice(0, 4), 'two'), part(page.notices.slice(4), 'three'))

  expect(await openNotices(ted.options)).toEqual(page.notices)
  expect(ted.asked.map((body) => body.iterationNextToken)).toEqual([undefined, 'two'])
})

it('accepts that there is nothing', async () => {
  const ted = fakeTed(json({ ...page, notices: [], totalNoticeCount: 0 }))

  expect(await openNotices(ted.options)).toEqual([])
})

it('refuses an incomplete list', async () => {
  const ted = fakeTed(part(page.notices.slice(0, 4), 'two'), part([], 'three'))

  await expect(openNotices(ted.options)).rejects.toThrow('4 of 6')
})

it.each([
  ['a server error', () => json({}, 503)],
  ['too many requests', () => json({}, 429)],
  ['a lost connection', () => new TypeError('fetch failed')],
  ['a search that ran out of time', () => json({ ...page, timedOut: true })],
])('tries again after %s', async (_, problem) => {
  const ted = fakeTed(problem(), problem(), json(page))

  expect(await openNotices(ted.options)).toHaveLength(6)
  expect(ted.wait.mock.calls).toEqual([[4000], [8000]])
})

it('gives up in the end', async () => {
  const ted = fakeTed(...Array.from({ length: 4 }, () => json({}, 502)))

  await expect(openNotices(ted.options)).rejects.toThrow('4 times in a row (HTTP 502)')
})

it('does not repeat a search that TED refuses', async () => {
  const ted = fakeTed(json({ message: 'Unknown field' }, 400))

  await expect(openNotices(ted.options)).rejects.toThrow('Unknown field')
  expect(ted.asked).toHaveLength(1)
})

it.each(['<html>Maintenance</html>', '{"notices": 3}'])('refuses %s', async (body) => {
  await expect(openNotices(fakeTed(new Response(body)).options)).rejects.toThrow('not a search')
})
