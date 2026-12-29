'use client'

import {
  INTRO_DEVICE,
  saveIntroVideoSchema,
  siteVideoPathOf,
  type SiteLanguage,
  type AdminIntroVideos,
  type IntroLanguagePlaces,
  type IntroVideo,
  type SiteVideoFileKind
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'
import { openVideo, posterOf, VIDEO_PROBLEM, VideoRefused, type VideoProblem } from '@/lib/site/intro-video-file'
import { refreshSiteWords } from '@/lib/site/refresh-site-words'
import { useObjectUrl } from './intro-video-add'
import { useVideoUpload } from './use-video-upload'

type Subtitles = Partial<Record<SiteLanguage, string>>

/** Whether a file of subtitles begins as WebVTT does, after a byte order mark if it has one. */
function isWebVtt(file: File): Promise<boolean> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : ''
      resolve(text.replace(/^\uFEFF/, '').startsWith('WEBVTT'))
    }
    reader.onerror = () => {
      resolve(false)
    }
    reader.readAsText(file.slice(0, 16))
  })
}

/** The languages that a video is shown in, on both devices and on each device by itself (I-235). */
export function standsOf(
  video: IntroVideo,
  places: readonly IntroLanguagePlaces[]
): Record<'shared' | 'computer' | 'phone', SiteLanguage[]> {
  const own = (device: 'computer' | 'phone'): SiteLanguage[] =>
    places.filter((each) => each[device].video === video.id).map(({ language }) => language)
  return {
    shared: places.filter(({ language }) => video.languages.includes(language)).map(({ language }) => language),
    [INTRO_DEVICE.Computer]: own(INTRO_DEVICE.Computer),
    [INTRO_DEVICE.Phone]: own(INTRO_DEVICE.Phone)
  }
}

/**
 * A video of the list (I-166): its name, its subtitles, its poster and its file, and where it stands (I-235): the languages that show it on both devices
 * and those that show it on a computer or on a phone alone. Which language shows which video is chosen below, for each language.
 */
export function IntroVideoCard({
  video,
  places,
  revision,
  justSaved,
  onChange
}: {
  video: IntroVideo
  /** What each language shows, to tell where the video stands. */
  places: readonly IntroLanguagePlaces[]
  /** The revision of the list that this page has: a save names it, and is refused when another admin saved first. */
  revision: number
  /** This card was saved just now: it is a new card, since what it shows is what the API kept, and says so. */
  justSaved: boolean
  onChange: (list: AdminIntroVideos, saved?: string) => void
}): JSX.Element {
  const t = useTranslations('AdminWebsite.videos')
  const errors = useTranslations('Errors')
  const [api] = useState(() => createApiClient())
  const upload = useVideoUpload()
  const [name, setName] = useState(video.name)
  const [subtitles, setSubtitles] = useState<Subtitles>(video.subtitles)
  const [poster, setPoster] = useState(video.poster)
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null)
  const [file, setFile] = useState({ key: video.video, seconds: video.seconds, shape: video.shape })
  const [problem, setProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [saved, setSaved] = useState(justSaved)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const preview = useObjectUrl(posterBlob)

  const stands = standsOf(video, places)
  const names = (languages: readonly SiteLanguage[]): string => languages.map((each) => LOCALE_NAMES[each]).join(', ')
  const shown = stands.shared.length + stands.computer.length + stands.phone.length > 0

  const edited = (): void => {
    setSaved(false)
  }
  const form = useApiForm({
    schema: saveIntroVideoSchema,
    send: (body) => api.PUT('/admin/site-content/videos/{id}', { params: { path: { id: video.id } }, body }),
    onSuccess: async (_body, answer) => {
      // The save went through whether or not the server's copy could be ended: it ends by itself in a minute
      await refreshSiteWords().catch(() => false)
      onChange(answer, video.id)
    }
  })

  /** Sends a file of this video; what comes back is its key, or nothing when it was refused or stopped (the reason is on the page). */
  async function send(kind: SiteVideoFileKind, blob: Blob): Promise<string | null> {
    setFailure(null)
    setBusy(true)
    try {
      const outcome = await upload.send(kind, blob)
      if ('file' in outcome) return outcome.file.key
      if ('failure' in outcome) setFailure(outcome.failure)
      return null
    } catch {
      setFailure(NETWORK_FAILURE)
      return null
    } finally {
      setBusy(false)
    }
  }

  async function chooseSubtitles(language: SiteLanguage, chosen: File | undefined): Promise<void> {
    setProblem(null)
    if (chosen === undefined) return
    if (!(await isWebVtt(chosen))) {
      setProblem(t('subtitlesRefused'))
      return
    }
    const key = await send('subtitles', new Blob([chosen], { type: 'text/vtt' }))
    if (key !== null) {
      edited()
      setSubtitles((before) => ({ ...before, [language]: key }))
    }
  }

  async function choosePoster(picture: File | undefined): Promise<void> {
    setProblem(null)
    if (picture === undefined) return
    try {
      const blob = await posterOf(picture)
      const key = await send('poster', blob)
      if (key !== null) {
        edited()
        setPoster(key)
        setPosterBlob(blob)
      }
    } catch {
      setProblem(t('posterRefused'))
    }
  }

  async function chooseVideo(chosen: File | undefined): Promise<void> {
    setProblem(null)
    if (chosen === undefined) return
    try {
      const opened = await openVideo(chosen)
      opened.close()
      const key = await send('video', chosen)
      if (key !== null) {
        edited()
        setFile({ key, seconds: opened.seconds, shape: opened.shape })
      }
    } catch (error) {
      const reason: VideoProblem = error instanceof VideoRefused ? error.problem : VIDEO_PROBLEM.NotPlayable
      setProblem(t(`problem.${reason}`))
    }
  }

  async function remove(): Promise<void> {
    setFailure(null)
    setBusy(true)
    try {
      const { data, error } = await api.DELETE('/admin/site-content/videos/{id}', {
        params: { path: { id: video.id } }
      })
      if (data === undefined) {
        setFailure(failureOf(error))
        return
      }
      await refreshSiteWords().catch(() => false)
      onChange(data)
    } catch {
      setFailure(NETWORK_FAILURE)
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  const body = {
    name: name.trim(),
    video: file.key,
    seconds: file.seconds,
    shape: file.shape,
    poster,
    subtitles: Object.fromEntries(Object.entries(subtitles)),
    revision
  }
  return (
    <li className="min-w-0">
      <form
        noValidate
        aria-label={video.name}
        data-testid="intro-video"
        className="grid min-w-0 gap-3 rounded-lg border p-3"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run(body)
        }}
      >
        <div className="flex flex-wrap items-start gap-3">
          {/* The poster as it is kept; one that was just replaced is a picture of this page's own until the save */}
          {/* eslint-disable-next-line @next/next/no-img-element -- the API serves it, not the optimizer, which would keep a copy */}
          <img
            src={preview ?? siteVideoPathOf(poster)}
            alt={t('posterOf', { name: video.name })}
            className="aspect-video w-40 rounded-md border bg-black object-contain"
          />
          <div className="grid min-w-0 flex-1 gap-1">
            <label className="grid min-w-0 max-w-full gap-1 text-sm">
              <span>{t('name')}</span>
              <Input
                name="name"
                value={name}
                maxLength={120}
                onChange={(event) => {
                  edited()
                  setName(event.target.value)
                }}
              />
            </label>
            <p className="text-sm text-muted-foreground">
              {t(file.shape === null ? 'details' : 'detailsShaped', {
                name: video.type === 'video/webm' ? 'WebM' : 'MP4',
                seconds: file.seconds,
                megabytes: (Math.round((video.bytes / 1024 / 1024) * 10) / 10).toLocaleString('en'),
                width: file.shape?.width ?? 0,
                height: file.shape?.height ?? 0
              })}
            </p>
          </div>
        </div>

        <div className="grid gap-1 text-sm" data-testid="intro-video-stands">
          {!shown && <p className="text-muted-foreground">{t('standsNone')}</p>}
          {stands.shared.length > 0 && <p>{t('standsShared', { languages: names(stands.shared) })}</p>}
          {stands.computer.length > 0 && <p>{t('standsComputer', { languages: names(stands.computer) })}</p>}
          {stands.phone.length > 0 && <p>{t('standsPhone', { languages: names(stands.phone) })}</p>}
        </div>

        <fieldset className="grid min-w-0 gap-2">
          {LOCALES.map((language) => (
            <div key={language} className="flex flex-wrap items-end gap-3">
              <label className="grid min-w-0 max-w-full gap-1 text-sm">
                <span>{t('subtitles', { language: LOCALE_NAMES[language] })}</span>
                <Input
                  type="file"
                  name={`subtitles-${language}`}
                  accept=".vtt,text/vtt"
                  disabled={busy}
                  onChange={(event) => {
                    void chooseSubtitles(language, event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
              </label>
              {subtitles[language] !== undefined && (
                <>
                  <span className="text-sm text-muted-foreground">
                    {t('subtitlesSet', { language: LOCALE_NAMES[language] })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-9 py-1 whitespace-normal"
                    onClick={() => {
                      edited()
                      setSubtitles((before) =>
                        Object.fromEntries(Object.entries(before).filter(([each]) => each !== language))
                      )
                    }}
                  >
                    {t('removeSubtitles', { language: LOCALE_NAMES[language] })}
                  </Button>
                </>
              )}
            </div>
          ))}
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <label className="grid min-w-0 max-w-full gap-1 text-sm">
            <span>{t('replacePoster')}</span>
            <Input
              type="file"
              name="poster"
              accept="image/*"
              disabled={busy}
              onChange={(event) => {
                void choosePoster(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>
          <label className="grid min-w-0 max-w-full gap-1 text-sm">
            <span>{t('replaceVideo')}</span>
            <Input
              type="file"
              name="video"
              accept="video/mp4,video/webm"
              disabled={busy}
              onChange={(event) => {
                void chooseVideo(event.target.files?.[0])
                event.target.value = ''
              }}
            />
          </label>
        </div>

        {upload.progress !== null && (
          <p role="status">
            <progress value={upload.progress} max={1} className="mr-2 align-middle" />
            {t('uploading', { percent: Math.round(upload.progress * 100) })}
            <Button type="button" variant="outline" size="sm" className="ml-3" onClick={upload.stop}>
              {t('stop')}
            </Button>
          </p>
        )}
        {problem !== null && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        {form.invalid.length > 0 && (
          <p role="alert" className="text-sm text-destructive">
            {errors('validation')}
          </p>
        )}
        <FormFailure failure={failure ?? form.failure} />
        {saved && <p role="status">{t('saved')}</p>}

        {confirming ? (
          <div
            role="alertdialog"
            aria-label={t('delete')}
            className="grid gap-2 rounded-md border border-destructive p-3"
          >
            <p>{t('confirm', { name: video.name })}</p>
            {stands.shared.length > 0 && <p>{t('confirmShared', { languages: names(stands.shared) })}</p>}
            {stands.computer.length > 0 && <p>{t('confirmComputer', { languages: names(stands.computer) })}</p>}
            {stands.phone.length > 0 && <p>{t('confirmPhone', { languages: names(stands.phone) })}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void remove()}>
                {t('confirmYes')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirming(false)
                }}
              >
                {t('confirmNo')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (shown) setConfirming(true)
                else void remove()
              }}
            >
              {t('delete')}
            </Button>
          </div>
        )}
      </form>
    </li>
  )
}
