'use client'

import {
  addBotSourceSchema,
  type BotSource,
  type BotSourceList,
  type LibrarySource,
  markBotSourceSchema,
  removeBotSourceSchema
} from '@quaerentor/contracts'
import { useRouter } from 'next/navigation'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { useDraftScope } from '@/components/bots/draft/draft-scope'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { ChosenCard } from './chosen-card'
import { LibraryCard } from './library-card'
import { AddOwnSource } from './add-own-source'

/** The choice of a bot's sources from the shared library: what it takes, what the library has, and a source of one's own. */
export function SourcesEditor({
  botId,
  leavesOut,
  initialSources,
  library
}: {
  botId: string
  leavesOut: boolean
  initialSources: readonly BotSource[]
  library: readonly LibrarySource[]
}): JSX.Element {
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [sources, setSources] = useState(initialSources)
  const inDraft = useDraftScope().view === 'draft'
  const params = { path: { botId } }
  const changed = (list: BotSourceList): void => {
    setSources(list.sources)
    router.refresh()
  }
  const adding = useApiForm({
    schema: addBotSourceSchema,
    send: (body) =>
      inDraft
        ? api.POST('/bots/{botId}/draft/sources', { params, body })
        : api.POST('/bots/{botId}/sources', { params, body }),
    onSuccess: (_body, list) => {
      changed(list)
    }
  })
  const removing = useApiForm({
    schema: removeBotSourceSchema,
    send: (body) =>
      inDraft
        ? api.POST('/bots/{botId}/draft/sources/removals', { params, body })
        : api.POST('/bots/{botId}/sources/removals', { params, body }),
    onSuccess: (_body, list) => {
      changed(list)
    }
  })
  const marking = useApiForm({
    schema: markBotSourceSchema,
    send: (body) =>
      inDraft
        ? api.POST('/bots/{botId}/draft/sources/marks', { params, body })
        : api.POST('/bots/{botId}/sources/marks', { params, body }),
    onSuccess: (_body, list) => {
      changed(list)
    }
  })
  const pending = adding.pending || removing.pending || marking.pending

  return (
    <>
      <ChosenCard
        botId={botId}
        sources={sources}
        leavesOut={leavesOut}
        pending={pending}
        action={<AddOwnSource botId={botId} api={api} onAdded={changed} />}
        onRemove={({ kind, address }) => {
          void removing.run({ kind, address })
        }}
        onMark={({ kind, address }, isPrivate) => {
          void marking.run({ kind, address, private: isPrivate })
        }}
      />
      <FormFailure failure={marking.failure ?? removing.failure ?? adding.failure} />
      <LibraryCard
        library={library}
        chosenIds={new Set(sources.flatMap(({ sourceId }) => sourceId ?? []))}
        pending={pending}
        onAdd={({ id }) => {
          void adding.run({ sourceId: id })
        }}
      />
    </>
  )
}
