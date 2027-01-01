'use client'

import { avatarSchema, updateAccountSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type ChangeEvent, type JSX, useState } from 'react'
import { z } from 'zod'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { Link, useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { avatarImageOf } from '@/lib/avatar/avatar-image'
import { valuesOf } from '@/lib/forms/field-values'
import { useApiForm } from '@/lib/forms/use-api-form'
import { SECURITY_PATH } from '@/lib/session/areas'
import { Avatar } from './avatar'
import { SettingsCard } from './settings-card'

/** The user's name and avatar; each is saved by itself. */
export function ProfileCard({
  name,
  email,
  avatarUrl
}: {
  name: string | null
  email: string | null
  avatarUrl: string | null
}): JSX.Element {
  const t = useTranslations('Settings')
  const fields = useTranslations('Fields')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const [saved, setSaved] = useState(false)
  const [notAnImage, setNotAnImage] = useState(false)

  // The header and the page read the account again
  const onSuccess = (): void => {
    setSaved(true)
    router.refresh()
  }
  const rename = useApiForm({
    schema: updateAccountSchema,
    send: (body) => api.PATCH('/account', { body }),
    onSuccess
  })
  const upload = useApiForm({
    schema: avatarSchema,
    send: (body) => api.PUT('/account/avatar', { body }),
    onSuccess
  })
  const remove = useApiForm({
    schema: z.undefined(),
    send: () => api.DELETE('/account/avatar'),
    onSuccess
  })

  async function choose(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (file === undefined) return
    setSaved(false)
    setNotAnImage(false)
    try {
      await upload.run({ image: await avatarImageOf(file) })
    } catch {
      setNotAnImage(true)
    }
    // The same file may be chosen again
    input.value = ''
  }

  return (
    <SettingsCard id="profile" title={t('profile.title')} lead={t('profile.lead')}>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar url={avatarUrl} alt={t('profile.photo')} name={name} email={email} />
        <div className="flex flex-wrap gap-2">
          <Button
            asChild
            variant="outline"
            size="sm"
            className="has-[input:focus-visible]:ring-[3px] has-[input:focus-visible]:ring-ring/50"
          >
            <label>
              {t('profile.choose')}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={upload.pending}
                onChange={(event) => void choose(event)}
              />
            </label>
          </Button>
          {avatarUrl !== null && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={remove.pending}
              onClick={() => {
                setSaved(false)
                void remove.run(undefined)
              }}
            >
              {t('profile.remove')}
            </Button>
          )}
        </div>
      </div>
      {notAnImage && (
        <p role="alert" className="text-sm text-destructive">
          {t('profile.notAnImage')}
        </p>
      )}
      <form
        noValidate
        onSubmit={(event) => {
          setSaved(false)
          rename.submit(valuesOf)(event)
        }}
        className="grid gap-4"
      >
        <TextField
          name="name"
          autoComplete="name"
          label={fields('name.label')}
          defaultValue={name ?? ''}
          error={rename.invalid.includes('name') ? fields('name.error') : undefined}
        />
        <SubmitButton pending={rename.pending} label={t('save')} pendingLabel={t('saving')} />
      </form>
      <FormStatus text={saved ? t('saved') : null} />
      <FormFailure failure={rename.failure ?? upload.failure ?? remove.failure} />
      <div className="grid gap-1 border-t pt-4 text-sm">
        {email !== null && (
          <p data-selectable className="break-words">
            {t('profile.email', { email })}
          </p>
        )}
        <Link href={SECURITY_PATH} className="tap-line w-fit font-medium underline underline-offset-4">
          {t('profile.security')}
        </Link>
      </div>
    </SettingsCard>
  )
}
