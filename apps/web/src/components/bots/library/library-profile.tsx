'use client'

import { type BotProfile, type UpdateBotProfile, updateBotProfileSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { avatarImageOf, coverImageOf } from '@/lib/avatar/avatar-image'
import { useApiForm } from '@/lib/forms/use-api-form'
import { PublicChannelsCard } from './public-channels-card'
import { PublicProfileCard } from './public-profile-card'
import { PublishCard } from './publish-card'
import { SnapshotCard } from './snapshot-card'

const SLOT = { Image: 'image', Cover: 'cover' } as const
type Slot = (typeof SLOT)[keyof typeof SLOT]

/**
 * The public profile of a bot in the cabinet (task 25.2): the switch of the bots library, the author, the description, the cover and the two
 * pictures. Each change is sent by itself and answered with the whole profile, which the cards then show.
 */
export function LibraryProfile({ botId, initial }: { botId: string; initial: BotProfile }): JSX.Element {
  const t = useTranslations('Bots.library')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [profile, setProfile] = useState(initial)
  const [saved, setSaved] = useState(false)
  const [notAnImage, setNotAnImage] = useState<Slot | null>(null)
  const params = { path: { botId } }

  const done = (answer: BotProfile): void => {
    setProfile(answer)
    setSaved(true)
    // The preview below the profile is read on the server: it is read again with the profile saved
    router.refresh()
  }
  const change = useApiForm({
    schema: updateBotProfileSchema,
    send: (body) => api.PUT('/bots/{botId}/profile', { params, body }),
    onSuccess: (_body, answer: BotProfile) => {
      done(answer)
    }
  })
  const update = useApiForm({
    schema: z.object({}),
    send: () => api.POST('/bots/{botId}/profile/snapshot', { params }),
    onSuccess: (_body, answer: BotProfile) => {
      done(answer)
    }
  })
  const takeBack = useApiForm({
    schema: z.object({}),
    send: () => api.DELETE('/bots/{botId}/profile/snapshot', { params }),
    onSuccess: (_body, answer: BotProfile) => {
      done(answer)
    }
  })
  const upload = useApiForm({
    schema: z.object({ slot: z.enum([SLOT.Image, SLOT.Cover]), image: z.string().min(1) }),
    send: ({ slot, image }) =>
      api.PUT('/bots/{botId}/profile/images/{slot}', { params: { path: { botId, slot } }, body: { image } }),
    onSuccess: (_body, answer: BotProfile) => {
      done(answer)
    }
  })
  const remove = useApiForm({
    schema: z.object({ slot: z.enum([SLOT.Image, SLOT.Cover]) }),
    send: ({ slot }) => api.DELETE('/bots/{botId}/profile/images/{slot}', { params: { path: { botId, slot } } }),
    onSuccess: (_body, answer: BotProfile) => {
      done(answer)
    }
  })

  const pending = change.pending || update.pending || takeBack.pending || upload.pending || remove.pending
  const send = (body: UpdateBotProfile): Promise<void> => {
    setSaved(false)
    return change.run(body)
  }
  async function choose(slot: Slot, file: File): Promise<void> {
    setSaved(false)
    setNotAnImage(null)
    try {
      const image = slot === SLOT.Image ? await avatarImageOf(file) : await coverImageOf(file)
      await upload.run({ slot, image })
    } catch {
      setNotAnImage(slot)
    }
  }

  return (
    <>
      <PublishCard profile={profile} pending={pending} onChange={send} />
      <SnapshotCard
        profile={profile}
        pending={pending}
        onUpdate={() => {
          setSaved(false)
          return update.run({})
        }}
        onTakeBack={() => {
          setSaved(false)
          return takeBack.run({})
        }}
      />
      <PublicProfileCard
        profile={profile}
        pending={pending}
        notAnImage={notAnImage}
        onChange={send}
        onChoose={(slot, file) => {
          void choose(slot, file)
        }}
        onRemove={(slot) => {
          setSaved(false)
          void remove.run({ slot })
        }}
      />
      <PublicChannelsCard
        // The offers are of the profile as it was saved: the card starts again from the answer of each save
        key={JSON.stringify(profile.channels)}
        profile={profile}
        pending={pending}
        onSave={(channels) => send({ channels })}
      />
      <div className="grid gap-2">
        <FormStatus text={saved ? t('saved') : null} />
        <FormFailure
          failure={change.failure ?? update.failure ?? takeBack.failure ?? upload.failure ?? remove.failure}
        />
      </div>
    </>
  )
}
