import { type BotIdea, type BotLanguage, IDEA_STATE } from '@quaerentor/contracts'
import { useEffect, useState } from 'react'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'

/** How often the page asks what became of a sentence, and how long it waits for the answer in all. */
export const IDEA_POLL_MS = 1000
const IDEA_WAIT_MS = 90_000

export interface Idea {
  /** What the model answered, or nothing before a sentence is sent and while it is read. */
  readonly idea: BotIdea | null
  readonly pending: boolean
  readonly failure: Failure | null
  readonly ask: (sentence: string, language?: BotLanguage) => Promise<void>
}

/** A sentence sent to the model, and its answer awaited: the page stays where it is and asks until the answer is there. */
export function useIdea(): Idea {
  const [api] = useState(() => createApiClient())
  const [idea, setIdea] = useState<BotIdea | null>(null)
  const [waiting, setWaiting] = useState<{ id: string; until: number } | null>(null)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)

  useEffect(() => {
    if (waiting === null) return undefined
    const timer = setInterval(() => {
      const answered = (next: BotIdea): void => {
        setIdea(next)
        setWaiting(null)
      }
      // A request with no answer is asked again at the next tick, until the wait is over
      api
        .GET('/bot-ideas/{ideaId}', { params: { path: { ideaId: waiting.id } } })
        .then(({ data }) => {
          if (data !== undefined && data.state !== IDEA_STATE.Thinking) answered(data)
          else if (Date.now() > waiting.until) {
            answered({ id: waiting.id, state: IDEA_STATE.Failed, sentence: data?.sentence ?? '' })
          }
        })
        .catch(() => {
          if (Date.now() > waiting.until) answered({ id: waiting.id, state: IDEA_STATE.Failed, sentence: '' })
        })
    }, IDEA_POLL_MS)
    return () => {
      clearInterval(timer)
    }
  }, [api, waiting])

  async function ask(sentence: string, language?: BotLanguage): Promise<void> {
    setSending(true)
    setFailure(null)
    setIdea(null)
    setWaiting(null)
    try {
      const { data, error } = await api.POST('/bot-ideas', {
        body: {
          sentence,
          ...(language !== undefined && { language }),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
        }
      })
      if (data === undefined) setFailure(failureOf(error))
      else setWaiting({ id: data.id, until: Date.now() + IDEA_WAIT_MS })
    } catch {
      setFailure(NETWORK_FAILURE)
    } finally {
      setSending(false)
    }
  }

  return { idea, pending: sending || waiting !== null, failure, ask }
}
