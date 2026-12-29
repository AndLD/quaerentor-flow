'use client'

import {
  INTRO_DEVICE,
  saveIntroPlacesSchema,
  siteVideoPathOf,
  type AdminIntroVideos,
  type IntroDevice,
  type IntroLanguagePlaces,
  type IntroVideo,
  type SiteLanguage
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { LOCALE_NAMES } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { refreshSiteWords } from '@/lib/site/refresh-site-words'
import { IntroVideoPlayers, type PlayerChoice } from './intro-video-players'

const DEVICES: readonly IntroDevice[] = [INTRO_DEVICE.Computer, INTRO_DEVICE.Phone]

/** The video that a language has now, shared by both devices: the one whose languages name it. */
export const sharedVideoOf = (videos: readonly IntroVideo[], language: SiteLanguage): IntroVideo | undefined =>
  videos.find(({ languages }) => languages.includes(language))

/** What one language shows (I-235): its video on both devices, another video for either, and the player of each; one form and one save for the language. */
function LanguagePlaces({
  places,
  videos,
  revision,
  justSaved,
  onChange
}: {
  places: IntroLanguagePlaces
  videos: readonly IntroVideo[]
  revision: number
  justSaved: boolean
  onChange: (list: AdminIntroVideos, saved?: string) => void
}): JSX.Element {
  const t = useTranslations('AdminWebsite.videos.where')
  const errors = useTranslations('Errors')
  const { language } = places
  const [api] = useState(() => createApiClient())
  const [shared, setShared] = useState<string | null>(sharedVideoOf(videos, language)?.id ?? null)
  const [own, setOwn] = useState<Readonly<Record<IntroDevice, string | null>>>({
    computer: places.computer.video,
    phone: places.phone.video
  })
  const [players, setPlayers] = useState<PlayerChoice>({ computer: places.computer.player, phone: places.phone.player })
  const [saved, setSaved] = useState(justSaved)
  const videoOf = (id: string | null): IntroVideo | undefined => videos.find((video) => video.id === id)
  const sharedVideo = videoOf(shared)
  const others = videos.filter(({ id }) => id !== shared)
  const edited = (): void => {
    setSaved(false)
  }

  const form = useApiForm({
    schema: saveIntroPlacesSchema,
    send: (body) => api.PUT('/admin/site-content/video-places/{language}', { params: { path: { language } }, body }),
    onSuccess: async (_body, answer) => {
      // The save went through whether or not the server's copy could be ended: it ends by itself in a minute
      await refreshSiteWords().catch(() => false)
      onChange(answer, language)
    }
  })
  const body = {
    shared,
    computer: { video: own.computer, player: players.computer },
    phone: { video: own.phone, player: players.phone },
    revision
  }
  /** The video that a device shows: its own, else the shared one that is given. */
  const shownOn = (device: IntroDevice, shared: IntroVideo): IntroVideo => videoOf(own[device]) ?? shared
  const firstOther = others[0]?.id
  return (
    <li className="min-w-0">
      <form
        noValidate
        aria-label={LOCALE_NAMES[language]}
        data-testid={`intro-places-${language}`}
        className="grid min-w-0 gap-3 rounded-lg border p-3"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run(body)
        }}
      >
        <h3 className="font-medium">{LOCALE_NAMES[language]}</h3>
        <label className="grid min-w-0 max-w-full gap-1 text-sm">
          <span>{t('shared')}</span>
          <select
            name="shared"
            value={shared ?? ''}
            className="h-9 min-w-0 rounded-md border bg-background px-2"
            onChange={(event) => {
              edited()
              const next = event.target.value === '' ? null : event.target.value
              setShared(next)
              // A device whose own video is the one that is now shared shows it as it does with none
              setOwn((before) => ({
                computer: before.computer === next ? null : before.computer,
                phone: before.phone === next ? null : before.phone
              }))
            }}
          >
            <option value="">{t('picture')}</option>
            {videos.map((video) => (
              <option key={video.id} value={video.id}>
                {video.name}
              </option>
            ))}
          </select>
        </label>

        {sharedVideo !== undefined && (
          <>
            <p className="text-sm text-muted-foreground">{t('onBoth')}</p>
            {DEVICES.map((device) => {
              const chosen = own[device]
              return (
                <div key={device} className="grid min-w-0 gap-2" data-testid={`own-${device}`}>
                  {chosen !== null ? (
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="grid min-w-0 max-w-full gap-1 text-sm">
                        <span>{t(`ownLabel.${device}`)}</span>
                        <select
                          name={`own-${device}`}
                          value={chosen}
                          className="h-9 min-w-0 rounded-md border bg-background px-2"
                          onChange={(event) => {
                            edited()
                            setOwn((before) => ({ ...before, [device]: event.target.value }))
                          }}
                        >
                          {others.map((video) => (
                            <option key={video.id} value={video.id}>
                              {video.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-auto min-h-8 whitespace-normal py-1"
                        onClick={() => {
                          edited()
                          setOwn((before) => ({ ...before, [device]: null }))
                        }}
                      >
                        {t(`sharedBack.${device}`)}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-auto min-h-8 whitespace-normal py-1"
                        disabled={firstOther === undefined}
                        onClick={() => {
                          edited()
                          setOwn((before) => ({ ...before, [device]: firstOther ?? null }))
                        }}
                      >
                        {t(`another.${device}`)}
                      </Button>
                      {others.length === 0 && <span className="text-sm text-muted-foreground">{t('noOther')}</span>}
                    </div>
                  )}
                </div>
              )
            })}
            <IntroVideoPlayers
              idPrefix={`places-${language}`}
              videos={{
                computer: previewOf(shownOn(INTRO_DEVICE.Computer, sharedVideo)),
                phone: previewOf(shownOn(INTRO_DEVICE.Phone, sharedVideo))
              }}
              choice={players}
              disabled={form.pending}
              onChange={(next) => {
                edited()
                setPlayers(next)
              }}
            />
          </>
        )}

        {form.invalid.length > 0 && (
          <p role="alert" className="text-sm text-destructive">
            {errors('validation')}
          </p>
        )}
        <FormFailure failure={form.failure} />
        {saved && <p role="status">{t('saved', { language: LOCALE_NAMES[language] })}</p>}
        <div>
          <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
        </div>
      </form>
    </li>
  )
}

const previewOf = (video: IntroVideo): { shape: IntroVideo['shape']; poster: string } => ({
  shape: video.shape,
  poster: siteVideoPathOf(video.poster)
})

/**
 * What each language of the website shows (I-235), one form for each: a video on both devices, which an admin may change for a computer or a phone by
 * another video, and the shape of the player of each device. The forms are of what the API answered last, so that a save of another admin's shows
 * after the next save or load.
 */
export function IntroVideoPlaces({
  list,
  languages,
  saved,
  onChange
}: {
  list: AdminIntroVideos
  /** The languages that the website offers: the answer holds all of them. */
  languages: readonly SiteLanguage[]
  /** The language that was saved just now. */
  saved: string | null
  onChange: (list: AdminIntroVideos, saved?: string) => void
}): JSX.Element {
  const t = useTranslations('AdminWebsite.videos.where')
  return (
    <section aria-labelledby="intro-places-title" className="grid min-w-0 gap-3" data-testid="intro-places">
      <h3 id="intro-places-title" className="font-medium">
        {t('title')}
      </h3>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <ul className="grid min-w-0 gap-4">
        {list.places
          .filter(({ language }) => languages.includes(language))
          .map((places) => (
            // A language that was saved again is a new form, so that what it shows is what the API kept; one that another language's save did not touch is the same form
            <LanguagePlaces
              key={JSON.stringify([
                places,
                sharedVideoOf(list.videos, places.language)?.id ?? null,
                list.videos.map(({ id, name, poster, shape }) => [id, name, poster, shape])
              ])}
              places={places}
              videos={list.videos}
              revision={list.revision ?? 0}
              justSaved={saved === places.language}
              onChange={onChange}
            />
          ))}
      </ul>
    </section>
  )
}
