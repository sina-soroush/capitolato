import { useEffect, useRef, useState } from 'react'
import { type AnswerEvent, ApiError, ask, type Source } from './api'
import { useLanguage } from './language'

type Tool = Extract<AnswerEvent, { type: 'looking' }>['tool']

export type Exchange = {
  question: string
  answer: string
  sources: Source[]
  tool: Tool | null
  state: 'busy' | 'done' | 'problem' | 'tooMany'
}

/** Questions and their answers, the last one still being written. */
export function useConversation(tender?: string, documents: string[] = []) {
  const { language } = useLanguage()
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const running = useRef<AbortController>(null)
  useEffect(() => () => running.current?.abort(), [])

  const change = (changes: Partial<Exchange>) =>
    setExchanges((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...changes }])

  const put = async (question: string) => {
    running.current = new AbortController()
    const { signal } = running.current
    const history = exchanges
      .filter((one) => one.state === 'done')
      .slice(-5)
      .map((one) => ({ question: one.question, answer: one.answer.slice(0, 4000) }))
    setExchanges((all) => [
      ...all,
      { question, answer: '', sources: [], tool: null, state: 'busy' },
    ])

    let answer = ''
    let state: Exchange['state'] = 'done'
    try {
      for await (const event of ask({ question, language, history, tender, documents }, signal)) {
        if (event.type === 'looking') change({ tool: event.tool })
        if (event.type === 'text') change({ answer: (answer += event.text), tool: null })
        if (event.type === 'restart') change({ answer: (answer = '') })
        if (event.type === 'sources') change({ sources: event.sources })
        if (event.type === 'problem') state = 'problem'
      }
    } catch (error) {
      if (signal.aborted) return
      state = error instanceof ApiError && error.status === 429 ? 'tooMany' : 'problem'
    }
    change({ state })
  }

  return { exchanges, put, busy: exchanges.at(-1)?.state === 'busy' }
}
