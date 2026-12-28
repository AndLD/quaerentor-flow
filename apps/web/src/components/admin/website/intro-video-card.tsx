'use client'

import {
  saveIntroVideoSchema,
  SITE_LANGUAGES,
  siteVideoPathOf,
  type SiteLanguage,
  type AdminIntroVideos,
  type IntroVideo,
  type SiteVideoFileKind
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LOCALE_NAMES, LOCALES } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { useApiForm } from '@/lib/forms/use-api-form'
import { openVideo, posterOf, VIDEO_PROBLEM, VideoRefused, type VideoProblem } from '@/lib/site/intro-video-file'
import { refreshSiteWords } from '@/lib/site/refresh-site-words'
import { useObjectUrl } from './intro-video-add'
import { IntroVideoPlayers, type PlayerChoice } from './intro-video-players'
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

/**
 * A video of the list (I-166): its name, the languages that show it, its subtitles, its poster and its file. A language shows one video at most, so
 * ticking one that another video shows takes it from that video, and the card says so before the save.
 */
export function IntroVideoCard({
  video,
  others,
  revision,
  justSaved,
  onChange
}: {
  video: IntroVideo
  /** The other videos of the list as they are kept, to tell which language each shows now. */
  others: readonly IntroVideo[]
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
  const [languages, setLanguages] = useState<readonly SiteLanguage[]>(video.languages)
  const [subtitles, setSubtitles] = useState<Subtitles>(video.subtitles)
  const [poster, setPoster] = useState(video.poster)
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null)
  const [players, setPlayers] = useState<PlayerChoice>({ computer: video.computerPlayer, phone: video.phonePlayer })
  const [file, setFile] = useState({ key: video.video, seconds: video.seconds, shape: video.shape })
  const [problem, setProblem] = useState<string | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [saved, setSaved] = useState(justSaved)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const preview = useObjectUrl(posterBlob)

  const shownNow = (language: SiteLanguage): IntroVideo | null =>
    [video, ...others].find(({ languages: shown }) => shown.includes(language)) ?? null
  const takes = languages.flatMap((language) => {
    const holder = others.find(({ languages: shown }) => shown.includes(language))
    return holder === undefined || video.languages.includes(language) ? [] : [{ language, name: holder.name }]
  })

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
    computerPlayer: players.computer,
    phonePlayer: players.phone,
    poster,
    subtitles: Object.fromEntries(Object.entries(subtitles)),
    // The languages that are stored stay in the video whether or not the editor offers them: a save never takes one away that it did not show
    languages: SITE_LANGUAGES.filter((language) => languages.includes(language)),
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

        <IntroVideoPlayers
          idPrefix={`video-${video.id}`}
          shape={file.shape}
          poster={preview ?? siteVideoPathOf(poster)}
          choice={players}
          disabled={busy}
          onChange={(next) => {
            edited()
            setPlayers(next)
          }}
        />

        <fieldset className="grid min-w-0 gap-2">
          <legend className="text-sm font-medium">{t('shownIn')}</legend>
          {LOCALES.map((language) => {
            const now = shownNow(language)
            return (
              <div key={language} className="flex flex-wrap items-center gap-2">
                <Checkbox
                  id={`video-${video.id}-${language}`}
                  checked={languages.includes(language)}
                  onCheckedChange={(checked) => {
                    edited()
                    setLanguages(
                      checked === true ? [...languages, language] : languages.filter((each) => each !== language)
                    )
                  }}
                />
                <Label htmlFor={`video-${video.id}-${language}`}>{LOCALE_NAMES[language]}</Label>
                <span className="text-sm text-muted-foreground">
                  {now === null
                    ? t('showsPicture')
                    : now.id === video.id
                      ? t('showsThis')
                      : t('showsOther', { name: now.name })}
                </span>
              </div>
            )
          })}
          {takes.map(({ language, name: holder }) => (
            <p key={language} role="status" className="text-sm">
              {t('takes', { language: LOCALE_NAMES[language], name: holder })}
            </p>
          ))}
        </fieldset>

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
            <p>
              {t('confirm', {
                name: video.name,
                languages: video.languages.map((language) => LOCALE_NAMES[language]).join(', ')
              })}
            </p>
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
                if (video.languages.length > 0) setConfirming(true)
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
