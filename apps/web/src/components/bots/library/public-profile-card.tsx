'use client'

import { type BotProfile, MAX_PROFILE_DESCRIPTION_LENGTH, type UpdateBotProfile } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { TextAreaField } from '@/components/account/text-area-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { COVER_COLOR_CLASS, COVER_COLORS } from '@/lib/bots/library/cover-color'
import { cn } from '@/lib/utils'
import { ImageField } from './image-field'

type Slot = 'image' | 'cover'

/** The words and the pictures of a bot's public profile: its description, the cover's colour, and the image and the cover. */
export function PublicProfileCard({
  profile,
  pending,
  notAnImage,
  onChange,
  onChoose,
  onRemove
}: {
  profile: BotProfile
  pending: boolean
  notAnImage: Slot | null
  onChange: (change: UpdateBotProfile) => Promise<void>
  onChoose: (slot: Slot, file: File) => void
  onRemove: (slot: Slot) => void
}): JSX.Element {
  const t = useTranslations('Bots.library.profile')
  const [description, setDescription] = useState(profile.description)

  return (
    <SettingsCard id="public-profile" title={t('title')} lead={t('lead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void onChange({ description })
        }}
      >
        <TextAreaField
          name="description"
          label={t('description')}
          hint={t('descriptionHint', { max: MAX_PROFILE_DESCRIPTION_LENGTH })}
          value={description}
          maxLength={MAX_PROFILE_DESCRIPTION_LENGTH}
          rows={4}
          onChange={(event) => {
            setDescription(event.target.value)
          }}
        />
        <Button type="submit" disabled={pending || description.trim() === profile.description}>
          {t('save')}
        </Button>
      </form>
      <fieldset className="grid gap-2" disabled={pending}>
        <legend className="mb-1 text-sm font-medium">{t('cover')}</legend>
        <div className="flex flex-wrap gap-2">
          {COVER_COLORS.map((color) => (
            <label
              key={color}
              className={cn(
                'relative size-9 cursor-pointer rounded-md ring-offset-2 ring-offset-background has-[input:checked]:ring-2 has-[input:checked]:ring-foreground has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-ring',
                COVER_COLOR_CLASS[color]
              )}
            >
              <input
                type="radio"
                name="coverColor"
                value={color}
                className="sr-only"
                checked={profile.coverColor === color}
                onChange={() => {
                  void onChange({ coverColor: color })
                }}
              />
              <span className="sr-only">{t(`color.${color}`)}</span>
            </label>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            disabled={profile.coverColor === null}
            onClick={() => {
              void onChange({ coverColor: null })
            }}
          >
            {t('noColor')}
          </Button>
        </div>
        {profile.coverImage !== null && <p className="text-sm text-muted-foreground">{t('coverIsImage')}</p>}
      </fieldset>
      {profile.imagesAvailable ? (
        <>
          <ImageField
            testId="image-field"
            label={t('image')}
            hint={t('imageHint')}
            url={profile.image}
            pending={pending}
            notAnImage={notAnImage === 'image'}
            onChoose={(file) => {
              onChoose('image', file)
            }}
            onRemove={() => {
              onRemove('image')
            }}
          />
          <ImageField
            testId="cover-field"
            label={t('coverImage')}
            hint={t('coverImageHint')}
            url={profile.coverImage}
            wide
            pending={pending}
            notAnImage={notAnImage === 'cover'}
            onChoose={(file) => {
              onChoose('cover', file)
            }}
            onRemove={() => {
              onRemove('cover')
            }}
          />
        </>
      ) : (
        <p role="status" className="text-sm" data-testid="no-images">
          {t('noImages')}
        </p>
      )}
    </SettingsCard>
  )
}
