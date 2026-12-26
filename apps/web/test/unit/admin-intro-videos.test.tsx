import type { AdminIntroVideos, IntroVideo } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { IntroVideosEditor } from '../../src/components/admin/website/intro-videos-editor'
import { UploadStopped, VIDEO_PROBLEM, VideoRefused } from '../../src/lib/site/intro-video-file'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockOpen = jest.fn<Promise<unknown>, [File]>()
const mockUpload = jest.fn<Promise<unknown>, unknown[]>()
const mockRefresh = jest.fn<Promise<boolean>, []>()
const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({
  usePathname: () => '/en/admin/website',
  useRouter: () => mockRouter
}))
jest.mock('../../src/lib/site/refresh-site-words', () => ({ refreshSiteWords: () => mockRefresh() }))
jest.mock('../../src/lib/site/intro-video-file', () => ({
  ...jest.requireActual<object>('../../src/lib/site/intro-video-file'),
  openVideo: (file: File): unknown => mockOpen(file),
  posterOf: () => Promise.resolve(new Blob(['poster'], { type: 'image/jpeg' })),
  uploadVideoFile: (...parameters: unknown[]): unknown => mockUpload(...parameters)
}))

const name = (letter: string, ending: string): string =>
  `00000000-0000-4000-8000-0000000000${letter}${letter}.${ending}`
const key = (letter: string, ending: string): string => `site-videos/${name(letter, ending)}`

const video = (changes: Partial<IntroVideo> = {}): IntroVideo => ({
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Launch',
  video: key('a', 'mp4'),
  seconds: 42,
  poster: key('b', 'jpg'),
  subtitles: {},
  languages: ['uk'],
  type: 'video/mp4',
  bytes: 5 * 1024 * 1024,
  ...changes
})

const list = (...videos: IntroVideo[]): AdminIntroVideos => ({ keeps: true, revision: 3, change: null, videos })

const opened = {
  seconds: 42,
  frameAt: jest.fn(() => Promise.resolve(new Blob(['frame'], { type: 'image/jpeg' }))),
  close: jest.fn()
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRefresh.mockResolvedValue(true)
  mockOpen.mockResolvedValue(opened)
  URL.createObjectURL = jest.fn(() => 'blob:preview')
  URL.revokeObjectURL = jest.fn()
})

const file = (fileName: string, type: string): File => new File(['x'], fileName, { type })

describe('the intro video in the admin area (I-166)', () => {
  it('says that no file is kept, and offers no upload, when the service has no storage', () => {
    renderIn('en', <IntroVideosEditor initial={{ keeps: false, revision: null, change: null, videos: [] }} />)

    expect(screen.getByRole('status')).toHaveTextContent('The service keeps no files now')
    expect(screen.queryByTestId('intro-video-add')).toBeNull()
    expect(document.querySelector('input[type="file"]')).toBeNull()
  })

  it('says that the landing page shows its picture while there is no video', () => {
    renderIn('en', <IntroVideosEditor initial={list()} />)

    expect(screen.getByText('No video yet. The landing page shows its picture in every language.')).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Add a video' })).toBeInTheDocument()
  })

  describe('adding a video', () => {
    const choose = async (form: HTMLElement, video = file('launch.mp4', 'video/mp4')): Promise<void> => {
      fireEvent.change(form.querySelector('[name="video"]') as Element, { target: { files: [video] } })
      await within(form).findByText(/launch\.mp4: 42 s/)
    }

    it('opens the file in the browser, uploads the video and the poster, and adds a video with no language', async () => {
      mockUpload.mockImplementation((kind: unknown) =>
        Promise.resolve({ file: { key: kind === 'video' ? key('c', 'mp4') : key('d', 'jpg'), bytes: 1 } })
      )
      const created = list(video({ id: '00000000-0000-4000-8000-000000000002', name: 'launch', languages: [] }))
      const asked = stubApi({ 'POST /api/admin/site-content/videos': () => json(created) })
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = screen.getByRole('form', { name: 'Add a video' })

      await choose(form)
      await waitFor(() => {
        expect(form.querySelector('img')).not.toBeNull()
      })
      expect(within(form).getByLabelText('Name (shown in this list only)')).toHaveValue('launch')
      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

      expect(await within(form).findByText(/The video is added/)).toBeInTheDocument()
      expect(mockUpload.mock.calls.map(([kind]) => kind as string)).toEqual(['video', 'poster'])
      expect(asked).toEqual([
        {
          method: 'POST',
          path: '/api/admin/site-content/videos',
          body: { name: 'launch', video: key('c', 'mp4'), seconds: 42, poster: key('d', 'jpg'), subtitles: {} }
        }
      ])
      // It is in the list now, shown in no language
      expect(screen.getByRole('form', { name: 'launch' })).toBeInTheDocument()
    })

    it.each([
      [VIDEO_PROBLEM.NotPlayable, /cannot play the file/],
      [VIDEO_PROBLEM.TooLarge, /larger than 100 MB/],
      [VIDEO_PROBLEM.WrongType, /MP4 \(H\.264\) or a WebM/],
      [VIDEO_PROBLEM.TooLong, /longer than an hour/]
    ])(
      'refuses a file that the browser cannot take (%s) with the reason, and sends nothing',
      async (problem, reason) => {
        mockOpen.mockRejectedValue(new VideoRefused(problem))
        renderIn('en', <IntroVideosEditor initial={list()} />)
        const form = screen.getByRole('form', { name: 'Add a video' })

        fireEvent.change(form.querySelector('[name="video"]') as Element, {
          target: { files: [file('x.mov', 'video/quicktime')] }
        })

        expect(await within(form).findByRole('alert')).toHaveTextContent(reason)
        expect(within(form).getByRole('button', { name: 'Upload the video' })).toBeDisabled()
        expect(mockUpload).not.toHaveBeenCalled()
      }
    )

    it('adds nothing and throws away the video that was kept when the poster’s upload is refused', async () => {
      mockUpload.mockImplementation((kind: unknown) =>
        Promise.resolve(kind === 'video' ? { file: { key: key('c', 'mp4'), bytes: 1 } } : { failure: 'file_too_large' })
      )
      const asked = stubApi({
        [`DELETE /api/admin/site-content/video-files/${name('c', 'mp4')}`]: () => json(list())
      })
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = screen.getByRole('form', { name: 'Add a video' })
      await choose(form)
      await waitFor(() => {
        expect(form.querySelector('img')).not.toBeNull()
      })

      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

      expect(await within(form).findByRole('alert')).toHaveTextContent('This file is too large.')
      await waitFor(() => {
        expect(asked.map(({ method, path }) => `${method} ${path}`)).toEqual([
          `DELETE /api/admin/site-content/video-files/${name('c', 'mp4')}`
        ])
      })
    })

    it('stops an upload, adds nothing, and says so', async () => {
      mockUpload.mockRejectedValue(new UploadStopped())
      const asked = stubApi({})
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = screen.getByRole('form', { name: 'Add a video' })
      await choose(form)
      await waitFor(() => {
        expect(form.querySelector('img')).not.toBeNull()
      })

      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

      expect(await within(form).findByText('The upload was stopped. Nothing was added.')).toBeInTheDocument()
      expect(asked).toEqual([])
    })
  })

  describe('a video of the list', () => {
    it('says which video each language shows, and that ticking a language that another video has takes it, before the save', () => {
      const first = video()
      const second = video({ id: '00000000-0000-4000-8000-000000000002', name: 'Reel', languages: ['en'] })
      renderIn('en', <IntroVideosEditor initial={list(first, second)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      expect(within(card).getByText('shows this video')).toBeInTheDocument()
      expect(within(card).getByText('shows “Reel”')).toBeInTheDocument()
      expect(within(card).getByText('shows the picture')).toBeInTheDocument()
      expect(within(card).queryByText(/Saving takes/)).toBeNull()

      fireEvent.click(within(card).getByRole('checkbox', { name: 'English' }))

      expect(within(card).getByText('Saving takes English from “Reel”.')).toBeInTheDocument()
    })

    it('saves the name, the languages and the subtitles, and shows what the API kept', async () => {
      const first = video()
      const kept = video({ name: 'Launch 2', languages: ['uk', 'ru'], subtitles: { ru: key('e', 'vtt') } })
      mockUpload.mockResolvedValue({ file: { key: key('e', 'vtt'), bytes: 1 } })
      const asked = stubApi({ [`PUT /api/admin/site-content/videos/${first.id}`]: () => json(list(kept)) })
      renderIn('en', <IntroVideosEditor initial={list(first)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.change(card.querySelector('[name="name"]') as Element, { target: { value: 'Launch 2' } })
      fireEvent.click(within(card).getByRole('checkbox', { name: 'Русский' }))
      const subtitles = new File(['WEBVTT\n\n'], 'ru.vtt', { type: 'text/vtt' })
      fireEvent.change(card.querySelector('[name="subtitles-ru"]') as Element, { target: { files: [subtitles] } })
      await within(card).findByText('Subtitles for Русский are set.')
      fireEvent.click(within(card).getByRole('button', { name: 'Save' }))

      expect(await screen.findByRole('status')).toHaveTextContent('Saved.')
      expect(asked[0]?.body).toEqual({
        name: 'Launch 2',
        video: first.video,
        seconds: 42,
        poster: first.poster,
        subtitles: { ru: key('e', 'vtt') },
        languages: ['uk', 'ru'],
        revision: 3
      })
      expect(mockRefresh).toHaveBeenCalled()
    })

    it('refuses subtitles that are not WebVTT, before they are sent', async () => {
      renderIn('en', <IntroVideosEditor initial={list(video())} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.change(card.querySelector('[name="subtitles-en"]') as Element, {
        target: { files: [new File(['1\n00:00 --> 00:01\nHi'], 'en.srt', { type: '' })] }
      })

      expect(await within(card).findByRole('alert')).toHaveTextContent('must begin with WEBVTT')
      expect(mockUpload).not.toHaveBeenCalled()
    })

    it('asks first when a video that is shown is deleted, and deletes it when the admin says so', async () => {
      const shown = video({ languages: ['uk', 'en'] })
      const asked = stubApi({ [`DELETE /api/admin/site-content/videos/${shown.id}`]: () => json(list()) })
      renderIn('en', <IntroVideosEditor initial={list(shown)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.click(within(card).getByRole('button', { name: 'Delete' }))
      expect(within(card).getByRole('alertdialog')).toHaveTextContent('“Launch” is shown in Українська, English.')
      fireEvent.click(within(card).getByRole('button', { name: 'Keep it' }))
      expect(asked).toEqual([])
      fireEvent.click(within(card).getByRole('button', { name: 'Delete' }))
      fireEvent.click(within(card).getByRole('button', { name: 'Delete the video' }))

      await waitFor(() => {
        expect(screen.queryByRole('form', { name: 'Launch' })).toBeNull()
      })
      expect(asked.map(({ method }) => method)).toEqual(['DELETE'])
    })

    it('deletes a video that is shown nowhere without asking', async () => {
      const unused = video({ languages: [] })
      const asked = stubApi({ [`DELETE /api/admin/site-content/videos/${unused.id}`]: () => json(list()) })
      renderIn('en', <IntroVideosEditor initial={list(unused)} />)

      fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

      await waitFor(() => {
        expect(screen.queryByRole('form', { name: 'Launch' })).toBeNull()
      })
      expect(asked).toHaveLength(1)
    })
  })

  it('is in the language of the page', () => {
    renderIn('uk', <IntroVideosEditor initial={list(video())} />)

    expect(screen.getByRole('heading', { name: 'Вступне відео' })).toBeInTheDocument()
    expect(screen.getByText('показує це відео')).toBeInTheDocument()
  })
})
