'use client'

import type { AdminIntroVideos, VideoShape } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useEffect, useMemo, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createApiClient } from '@/lib/api/client'
import { type Failure, failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { type OpenedVideo, openVideo, posterOf, VideoRefused, type VideoProblem } from '@/lib/site/intro-video-file'
import { IntroVideoPlayers, type PlayerChoice } from './intro-video-players'
import { useVideoUpload } from './use-video-upload'

/** The name that a file gives a video: its own, without the ending. */
const nameOf = (file: File): string => file.name.replace(/\.[^.]+$/, '').slice(0, 120)

/** The name of an uploaded file in its key: what the API's route for a file that no video names takes. */
export const fileNameOf = (key: string): string => key.slice(key.lastIndexOf('/') + 1)

/** A poster as a picture of the page: made from a blob, and given back when the page is done with it. */
export function useObjectUrl(blob: Blob | null): string | null {
  const address = useMemo(() => (blob === null ? null : URL.createObjectURL(blob)), [blob])
  useEffect(
    () => () => {
      if (address !== null) URL.revokeObjectURL(address)
    },
    [address]
  )
  return address
}

/**
 * The form that adds a video (I-166): the file is opened by the browser first, so that one it cannot play is refused here with the reason; the
 * poster is a frame that the admin chooses or a picture of theirs; the files go to the API one after the other with their progress, and a video
 * is added to the list only when every file is kept. A file left behind by a refusal or a stop is thrown away.
 */
export function IntroVideoAdd({
  full,
  onAdded
}: {
  full: boolean
  onAdded: (list: AdminIntroVideos) => void
}): JSX.Element {
  const t = useTranslations('AdminWebsite.videos')
  const [api] = useState(() => createApiClient())
  const upload = useVideoUpload()
  const opened = useRef<OpenedVideo | null>(null)
  const frames = useRef(0)
  const [file, setFile] = useState<File | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [shape, setShape] = useState<VideoShape | null>(null)
  const [players, setPlayers] = useState<PlayerChoice>({ computer: null, phone: null })
  const [second, setSecond] = useState(0)
  const [poster, setPoster] = useState<Blob | null>(null)
  const [name, setName] = useState('')
  const [checking, setChecking] = useState(false)
  const [problem, setProblem] = useState<VideoProblem | 'posterRefused' | null>(null)
  const [uploading, setUploading] = useState(false)
  const [stopped, setStopped] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [added, setAdded] = useState(false)
  const preview = useObjectUrl(poster)

  useEffect(
    () => () => {
      opened.current?.close()
    },
    []
  )

  const forget = (): void => {
    opened.current?.close()
    opened.current = null
    setFile(null)
    setPoster(null)
    setSeconds(0)
    setSecond(0)
    setName('')
    setPlayers({ computer: null, phone: null })
  }

  async function frameAt(at: number): Promise<void> {
    const mine = ++frames.current
    try {
      const frame = await opened.current?.frameAt(at)
      if (frame !== undefined && mine === frames.current) setPoster(frame)
    } catch {
      if (mine === frames.current) setProblem('posterRefused')
    }
  }

  async function choose(chosen: File | undefined): Promise<void> {
    forget()
    setProblem(null)
    setStopped(false)
    setFailure(null)
    setAdded(false)
    if (chosen === undefined) return
    setChecking(true)
    try {
      const video = await openVideo(chosen)
      opened.current = video
      setFile(chosen)
      setSeconds(video.seconds)
      setShape(video.shape)
      setName(nameOf(chosen))
      const start = Math.min(1, video.seconds / 2)
      setSecond(start)
      await frameAt(start)
    } catch (error) {
      setProblem(error instanceof VideoRefused ? error.problem : 'notPlayable')
    } finally {
      setChecking(false)
    }
  }

  async function ownPoster(picture: File | undefined): Promise<void> {
    if (picture === undefined) return
    setProblem(null)
    frames.current++
    try {
      setPoster(await posterOf(picture))
    } catch {
      setProblem('posterRefused')
    }
  }

  /** Throws away the files that were kept for a video that is not added. */
  async function tidy(keys: readonly string[]): Promise<void> {
    await Promise.all(
      keys.map((key) =>
        api
          .DELETE('/admin/site-content/video-files/{name}', { params: { path: { name: fileNameOf(key) } } })
          .catch(() => null)
      )
    )
  }

  async function run(): Promise<void> {
    if (file === null || poster === null) return
    setFailure(null)
    setStopped(false)
    setUploading(true)
    const kept: string[] = []
    try {
      const sent = await upload.send('video', file)
      if (!('file' in sent)) {
        report(sent)
        return
      }
      kept.push(sent.file.key)
      const picture = await upload.send('poster', poster)
      if (!('file' in picture)) {
        report(picture, kept)
        return
      }
      kept.push(picture.file.key)
      const { data, error } = await api.POST('/admin/site-content/videos', {
        body: {
          name: name.trim(),
          video: sent.file.key,
          seconds,
          shape,
          computerPlayer: players.computer,
          phonePlayer: players.phone,
          poster: picture.file.key,
          subtitles: {}
        }
      })
      if (data === undefined) {
        setFailure(failureOf(error))
        await tidy(kept)
        return
      }
      forget()
      setAdded(true)
      onAdded(data)
    } catch {
      setFailure(NETWORK_FAILURE)
      await tidy(kept)
    } finally {
      setUploading(false)
    }
  }

  function report(outcome: { failure: Failure } | { stopped: true }, kept: readonly string[] = []): void {
    if ('stopped' in outcome) setStopped(true)
    else setFailure(outcome.failure)
    void tidy(kept)
  }

  return (
    <form
      noValidate
      aria-label={t('addTitle')}
      data-testid="intro-video-add"
      className="grid min-w-0 gap-3 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault()
        void run()
      }}
    >
      <h3 className="font-medium">{t('addTitle')}</h3>
      <label className="grid min-w-0 max-w-full gap-1 text-sm">
        <span>{t('file')}</span>
        <Input
          type="file"
          name="video"
          accept="video/mp4,video/webm"
          disabled={uploading || full}
          onChange={(event) => {
            void choose(event.target.files?.[0])
            event.target.value = ''
          }}
        />
      </label>
      {checking && <p role="status">{t('checking')}</p>}
      {problem !== null && (
        <p role="alert" className="text-sm text-destructive">
          {problem === 'posterRefused' ? t('posterRefused') : t(`problem.${problem}`)}
        </p>
      )}
      {file !== null && (
        <>
          <p className="text-sm text-muted-foreground">
            {t(shape === null ? 'details' : 'detailsShaped', {
              name: file.name,
              seconds,
              megabytes: (Math.round((file.size / 1024 / 1024) * 10) / 10).toLocaleString('en'),
              width: shape?.width ?? 0,
              height: shape?.height ?? 0
            })}
          </p>
          <fieldset className="grid min-w-0 gap-2">
            <legend className="text-sm font-medium">{t('posterTitle')}</legend>
            {preview !== null && (
              // eslint-disable-next-line @next/next/no-img-element -- a picture made in this page, which the optimizer cannot reach
              <img
                src={preview}
                alt={t('posterOf', { name })}
                className="aspect-video w-full max-w-sm rounded-md border bg-black object-contain"
              />
            )}
            <label className="grid min-w-0 max-w-full gap-1 text-sm">
              <span>{t('frame', { seconds: Math.round(second) })}</span>
              <input
                type="range"
                name="frame"
                min={0}
                max={seconds}
                step={0.5}
                value={second}
                disabled={uploading}
                onChange={(event) => {
                  setSecond(Number(event.target.value))
                  void frameAt(Number(event.target.value))
                }}
              />
            </label>
            <label className="grid min-w-0 max-w-full gap-1 text-sm">
              <span>{t('ownPoster')}</span>
              <Input
                type="file"
                name="poster"
                accept="image/*"
                disabled={uploading}
                onChange={(event) => {
                  void ownPoster(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
            </label>
          </fieldset>
          {preview !== null && (
            <IntroVideoPlayers
              idPrefix="new-video"
              shape={shape}
              poster={preview}
              choice={players}
              disabled={uploading}
              onChange={setPlayers}
            />
          )}
          <label className="grid min-w-0 max-w-full gap-1 text-sm">
            <span>{t('name')}</span>
            <Input
              name="name"
              value={name}
              maxLength={120}
              disabled={uploading}
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
          </label>
        </>
      )}
      {upload.progress !== null && (
        <p role="status">
          <progress value={upload.progress} max={1} className="mr-2 align-middle" />
          {t('uploading', { percent: Math.round(upload.progress * 100) })}
        </p>
      )}
      {stopped && <p role="status">{t('stopped')}</p>}
      {added && <p role="status">{t('added')}</p>}
      <FormFailure failure={failure} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={uploading || file === null || poster === null || name.trim() === ''}>
          {t('upload')}
        </Button>
        {uploading && (
          <Button type="button" variant="outline" onClick={upload.stop}>
            {t('stop')}
          </Button>
        )}
      </div>
    </form>
  )
}
