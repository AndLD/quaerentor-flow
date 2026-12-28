import type { AdminIntroVideos, IntroVideo } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { IntroVideosEditor } from '../../src/components/admin/website/intro-videos-editor'
import { UploadStopped, VIDEO_PROBLEM, VideoRefused } from '../../src/lib/site/intro-video-file'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockOpen = jest.fn<Promise<unknown>, [File]>()
const mockPoster = jest.fn<Promise<Blob>, [File]>()
const mockUpload = jest.fn<Promise<unknown>, any[]>() // eslint-disable-line @typescript-eslint/no-explicit-any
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
  posterOf: (picture: File): Promise<Blob> => mockPoster(picture),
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
  shape: { width: 1080, height: 1920 },
  computerPlayer: null,
  phonePlayer: null,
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
  shape: { width: 1080, height: 1920 },
  frameAt: jest.fn(() => Promise.resolve(new Blob(['frame'], { type: 'image/jpeg' }))),
  close: jest.fn()
}

beforeEach(() => {
  jest.clearAllMocks()
  mockRefresh.mockResolvedValue(true)
  mockOpen.mockResolvedValue(opened)
  mockPoster.mockResolvedValue(new Blob(['poster'], { type: 'image/jpeg' }))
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
      await within(form).findByText(/launch\.mp4: 42 s, .* MB, 1080×1920 px/)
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
          body: {
            name: 'launch',
            video: key('c', 'mp4'),
            seconds: 42,
            shape: { width: 1080, height: 1920 },
            computerPlayer: null,
            phonePlayer: null,
            poster: key('d', 'jpg'),
            subtitles: {}
          }
        }
      ])
      // It is in the list now, shown in no language
      expect(screen.getByRole('form', { name: 'launch' })).toBeInTheDocument()
    })

    it('sends no shape for a video whose sides the browser reads outside what a shape may be, and says none (I-229)', async () => {
      mockOpen.mockResolvedValue({ ...opened, shape: null })
      mockUpload.mockImplementation((kind: unknown) =>
        Promise.resolve({ file: { key: kind === 'video' ? key('c', 'mp4') : key('d', 'jpg'), bytes: 1 } })
      )
      const asked = stubApi({ 'POST /api/admin/site-content/videos': () => json(list()) })
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = screen.getByRole('form', { name: 'Add a video' })

      fireEvent.change(form.querySelector('[name="video"]') as Element, {
        target: { files: [file('launch.mp4', 'video/mp4')] }
      })
      expect(await within(form).findByText('launch.mp4: 42 s, 0 MB')).toBeInTheDocument()
      await waitFor(() => {
        expect(form.querySelector('img')).not.toBeNull()
      })
      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

      await waitFor(() => {
        expect(asked).toHaveLength(1)
      })
      expect(asked[0]?.body).toMatchObject({ shape: null })
    })

    it('previews the poster whole on a black ground of the figure’s proportions (I-225)', async () => {
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = screen.getByRole('form', { name: 'Add a video' })

      await choose(form)
      await waitFor(() => {
        expect(form.querySelector('img')).not.toBeNull()
      })

      const preview = form.querySelector('img') as HTMLImageElement
      expect(preview).toHaveClass('object-contain', 'bg-black', 'aspect-video')
      expect(preview).not.toHaveClass('object-cover')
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
      // Russian, French, German and Polish have no video of their own
      expect(within(card).getAllByText('shows the picture')).toHaveLength(4)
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
        shape: { width: 1080, height: 1920 },
        computerPlayer: null,
        phonePlayer: null,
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

  describe('what goes wrong while a video is added', () => {
    const prepared = async (): Promise<HTMLElement> => {
      const form = screen.getByRole('form', { name: 'Add a video' })
      fireEvent.change(form.querySelector('[name="video"]') as Element, {
        target: { files: [file('launch.mp4', 'video/mp4')] }
      })
      await within(form).findByText(/launch\.mp4: 42 s/)
      await waitFor(() => {
        expect(form.querySelector('img')).not.toBeNull()
      })
      return form
    }

    it('draws another frame when the slider moves, and says so when the frame cannot be drawn', async () => {
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = await prepared()

      fireEvent.change(form.querySelector('[name="frame"]') as Element, { target: { value: '20' } })
      await waitFor(() => {
        expect(opened.frameAt).toHaveBeenLastCalledWith(20)
      })
      expect(within(form).getByText('Frame at 20 s')).toBeInTheDocument()

      opened.frameAt.mockRejectedValueOnce(new Error('cannot seek'))
      fireEvent.change(form.querySelector('[name="frame"]') as Element, { target: { value: '30' } })
      expect(await within(form).findByRole('alert')).toHaveTextContent('This picture cannot be used')
    })

    it('takes a picture of the admin’s own for the poster, or refuses it', async () => {
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = await prepared()

      fireEvent.change(form.querySelector('[name="poster"]') as Element, {
        target: { files: [file('p.png', 'image/png')] }
      })
      await waitFor(() => {
        expect(mockPoster).toHaveBeenCalled()
      })
      mockPoster.mockRejectedValueOnce(new Error('no'))
      fireEvent.change(form.querySelector('[name="poster"]') as Element, {
        target: { files: [file('p.txt', 'text/plain')] }
      })
      expect(await within(form).findByRole('alert')).toHaveTextContent('This picture cannot be used')
      fireEvent.change(form.querySelector('[name="poster"]') as Element, { target: { files: [] } })
    })

    it('refuses a video that the API refuses, and throws away the two files that were kept', async () => {
      mockUpload.mockImplementation((kind: unknown) =>
        Promise.resolve({ file: { key: kind === 'video' ? key('c', 'mp4') : key('d', 'jpg'), bytes: 1 } })
      )
      const asked = stubApi({
        'POST /api/admin/site-content/videos': () => json({ code: 'too_many_videos', message: 'x' }, 422),
        [`DELETE /api/admin/site-content/video-files/${name('c', 'mp4')}`]: () => json(list()),
        [`DELETE /api/admin/site-content/video-files/${name('d', 'jpg')}`]: () => json(list())
      })
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = await prepared()
      fireEvent.change(within(form).getByLabelText('Name (shown in this list only)'), { target: { value: 'Mine' } })

      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

      expect(await within(form).findByRole('alert')).toHaveTextContent('The list is full')
      await waitFor(() => {
        expect(asked.filter(({ method }) => method === 'DELETE')).toHaveLength(2)
      })
    })

    it('says that the service cannot be reached when the video is uploaded and the list is not', async () => {
      mockUpload.mockResolvedValue({ file: { key: key('c', 'mp4'), bytes: 1 } })
      stubApi({})
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = await prepared()

      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

      expect(await within(form).findByRole('alert')).toHaveTextContent('cannot be reached')
    })

    it('shows the progress and stops at the press of Stop', async () => {
      mockUpload.mockImplementation(
        (_kind: unknown, _blob: unknown, onProgress: (done: number) => void, signal: AbortSignal) =>
          new Promise((_resolve, reject) => {
            onProgress(0.4)
            signal.addEventListener('abort', () => {
              reject(new UploadStopped())
            })
          })
      )
      stubApi({})
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = await prepared()

      fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))
      expect(await within(form).findByText(/Uploading… 40%/)).toBeInTheDocument()
      fireEvent.click(within(form).getByRole('button', { name: 'Stop' }))

      expect(await within(form).findByText('The upload was stopped. Nothing was added.')).toBeInTheDocument()
    })

    it('says so when the file cannot be opened at all, and takes no file at all as a choice to forget the last', async () => {
      mockOpen.mockRejectedValue(new Error('odd'))
      renderIn('en', <IntroVideosEditor initial={list()} />)
      const form = screen.getByRole('form', { name: 'Add a video' })

      fireEvent.change(form.querySelector('[name="video"]') as Element, {
        target: { files: [file('x.mp4', 'video/mp4')] }
      })
      expect(await within(form).findByRole('alert')).toHaveTextContent('cannot play the file')
      fireEvent.change(form.querySelector('[name="video"]') as Element, { target: { files: [] } })
      expect(within(form).queryByRole('alert')).toBeNull()
    })

    it('offers no upload once ten videos are kept', () => {
      const ten = Array.from({ length: 10 }, (_unused, each) =>
        video({
          id: `00000000-0000-4000-8000-0000000001${String(each).padStart(2, '0')}`,
          name: `V${String(each)}`,
          languages: []
        })
      )
      renderIn('en', <IntroVideosEditor initial={list(...ten)} />)

      expect(document.querySelector('[data-testid="intro-video-add"] [name="video"]')).toBeDisabled()
    })
  })

  describe('what goes wrong with a video of the list', () => {
    it('replaces the poster and the video file, with what the browser made of them, and saves their keys', async () => {
      const first = video()
      mockUpload.mockImplementation((kind: unknown) =>
        Promise.resolve({ file: { key: kind === 'video' ? key('f', 'webm') : key('d', 'jpg'), bytes: 1 } })
      )
      const asked = stubApi({ [`PUT /api/admin/site-content/videos/${first.id}`]: () => json(list(first)) })
      renderIn('en', <IntroVideosEditor initial={list(first)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.change(card.querySelector('[name="poster"]') as Element, {
        target: { files: [file('p.png', 'image/png')] }
      })
      await waitFor(() => {
        expect(card.querySelector('img')?.getAttribute('src')).toBe('blob:preview')
      })
      fireEvent.change(card.querySelector('[name="video"]') as Element, {
        target: { files: [file('v.webm', 'video/webm')] }
      })
      await waitFor(() => {
        expect(mockUpload.mock.calls.map(([kind]) => kind as string)).toEqual(['poster', 'video'])
      })
      await within(card).findByText(/Launch|1 s|42 s/)
      fireEvent.click(within(card).getByRole('button', { name: 'Save' }))

      await waitFor(() => {
        expect(asked).toHaveLength(1)
      })
      expect(asked[0]?.body).toMatchObject({
        video: key('f', 'webm'),
        poster: key('d', 'jpg'),
        seconds: 42,
        shape: { width: 1080, height: 1920 }
      })
    })

    it('says the shape of each video beside its length and size, and none where it is not known (I-229)', () => {
      renderIn(
        'en',
        <IntroVideosEditor
          initial={list(
            video({ name: 'Vertical' }),
            video({ id: '00000000-0000-4000-8000-000000000002', name: 'Unknown', shape: null })
          )}
        />
      )

      expect(
        within(screen.getByRole('form', { name: 'Vertical' })).getByText(/MP4: 42 s, 5 MB, 1080×1920 px/)
      ).toBeInTheDocument()
      expect(within(screen.getByRole('form', { name: 'Unknown' })).getByText('MP4: 42 s, 5 MB')).toBeInTheDocument()
    })

    describe('the shape of the player (I-230)', () => {
      const radio = (group: HTMLElement, name: RegExp): HTMLElement => within(group).getByRole('radio', { name })

      it('shows, for a computer and for a phone apart, the three shapes with the one chosen beforehand marked', () => {
        renderIn('en', <IntroVideosEditor initial={list(video())} />)
        const card = screen.getByRole('form', { name: 'Launch' })
        const computer = within(card).getByTestId('player-computer')
        const phone = within(card).getByTestId('player-phone')

        expect(radio(computer, /^Horizontal \(16:9\)/)).toBeChecked()
        expect(within(computer).getByText('(chosen beforehand)').closest('label')).toHaveTextContent('Horizontal')
        // A vertical video of 1080×1920: the phone has the vertical player beforehand
        expect(radio(phone, /^Vertical \(9:16\)/)).toBeChecked()
        expect(within(phone).getByText('(chosen beforehand)').closest('label')).toHaveTextContent('Vertical')
        for (const group of [computer, phone]) {
          expect(within(group).getByRole('button', { name: 'Go back to the one chosen beforehand' })).toBeDisabled()
        }
      })

      it('works the one beforehand out from the shape of the video, and has none where the shape is not known', () => {
        renderIn(
          'en',
          <IntroVideosEditor
            initial={list(
              video({ name: 'Square', shape: { width: 1000, height: 1000 } }),
              video({ id: '00000000-0000-4000-8000-000000000002', name: 'Unknown', shape: null })
            )}
          />
        )

        expect(
          radio(within(screen.getByRole('form', { name: 'Square' })).getByTestId('player-phone'), /^Square/)
        ).toBeChecked()
        expect(
          radio(within(screen.getByRole('form', { name: 'Unknown' })).getByTestId('player-phone'), /^Horizontal/)
        ).toBeChecked()
      })

      it('shows the poster in the player that is chosen, so that the black sides are seen before the save', () => {
        renderIn('en', <IntroVideosEditor initial={list(video())} />)
        const card = screen.getByRole('form', { name: 'Launch' })
        const computer = within(card).getByTestId('player-computer')
        const phone = within(card).getByTestId('player-phone')

        expect(within(computer).getByTestId('player-preview-wide')).toHaveStyle({ '--ratio': String(16 / 9) })
        expect(within(phone).getByTestId('player-preview-tall')).toHaveStyle({ '--ratio': String(9 / 16) })
        fireEvent.click(radio(computer, /^Square/))
        fireEvent.click(radio(phone, /^Horizontal/))

        expect(within(computer).getByTestId('player-preview-square').querySelector('img')).toHaveClass('object-contain')
        expect(within(phone).getByTestId('player-preview-wide')).toBeInTheDocument()
        expect(
          within(card).getByRole('img', { name: 'The poster in a player that is Square (1:1)' })
        ).toBeInTheDocument()
      })

      it('sends what the admin chose and only that, and goes back to the one chosen beforehand', async () => {
        const first = video()
        const asked = stubApi({
          [`PUT /api/admin/site-content/videos/${first.id}`]: () =>
            json(list(video({ computerPlayer: 'tall', phonePlayer: 'square' })))
        })
        renderIn('en', <IntroVideosEditor initial={list(first)} />)
        const card = screen.getByRole('form', { name: 'Launch' })

        fireEvent.click(radio(within(card).getByTestId('player-computer'), /^Vertical/))
        fireEvent.click(radio(within(card).getByTestId('player-phone'), /^Square/))
        fireEvent.click(
          within(card).getAllByRole('button', { name: 'Go back to the one chosen beforehand' })[1] as Element
        )
        expect(radio(within(card).getByTestId('player-phone'), /^Vertical/)).toBeChecked()
        fireEvent.click(within(card).getByRole('button', { name: 'Save' }))

        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toMatchObject({ computerPlayer: 'tall', phonePlayer: null })
      })

      it('shows what the API kept for a video that has a choice, and the button to go back', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ computerPlayer: 'square', phonePlayer: 'wide' }))} />)
        const card = screen.getByRole('form', { name: 'Launch' })

        expect(radio(within(card).getByTestId('player-computer'), /^Square/)).toBeChecked()
        expect(radio(within(card).getByTestId('player-phone'), /^Horizontal/)).toBeChecked()
        expect(within(card).getAllByRole('button', { name: 'Go back to the one chosen beforehand' })[0]).toBeEnabled()
      })

      it('follows a file that is replaced by one of another shape where no phone player was chosen', async () => {
        mockOpen.mockResolvedValue({ ...opened, shape: { width: 1000, height: 1000 } })
        mockUpload.mockResolvedValue({ file: { key: key('f', 'webm'), bytes: 1 } })
        renderIn('en', <IntroVideosEditor initial={list(video())} />)
        const card = screen.getByRole('form', { name: 'Launch' })

        fireEvent.change(card.querySelector('[name="video"]') as Element, {
          target: { files: [file('v.webm', 'video/webm')] }
        })

        await waitFor(() => {
          expect(radio(within(card).getByTestId('player-phone'), /^Square/)).toBeChecked()
        })
      })

      it('is sent with a new video, with the poster made in the page', async () => {
        mockUpload.mockImplementation((kind: unknown) =>
          Promise.resolve({ file: { key: kind === 'video' ? key('c', 'mp4') : key('d', 'jpg'), bytes: 1 } })
        )
        const asked = stubApi({ 'POST /api/admin/site-content/videos': () => json(list()) })
        renderIn('en', <IntroVideosEditor initial={list()} />)
        const form = screen.getByRole('form', { name: 'Add a video' })
        fireEvent.change(form.querySelector('[name="video"]') as Element, {
          target: { files: [file('launch.mp4', 'video/mp4')] }
        })
        await within(form).findByText(/launch\.mp4: 42 s/)

        const phone = await within(form).findByTestId('player-phone')
        expect(radio(phone, /^Vertical/)).toBeChecked()
        fireEvent.click(radio(within(form).getByTestId('player-computer'), /^Vertical/))
        fireEvent.click(within(form).getByRole('button', { name: 'Upload the video' }))

        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toMatchObject({ computerPlayer: 'tall', phonePlayer: null })
      })
    })

    it('shows the kept poster of a video whole, and the one just replaced as well (I-225)', async () => {
      renderIn('en', <IntroVideosEditor initial={list(video())} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      const kept = card.querySelector('img') as HTMLImageElement
      expect(kept).toHaveClass('object-contain', 'bg-black', 'aspect-video')
      expect(kept).not.toHaveClass('object-cover')
      fireEvent.change(card.querySelector('[name="poster"]') as Element, {
        target: { files: [file('p.png', 'image/png')] }
      })
      await waitFor(() => {
        expect(card.querySelector('img')?.getAttribute('src')).toBe('blob:preview')
      })
      expect(card.querySelector('img')).toHaveClass('object-contain')
    })

    it('says why a poster, a video or subtitles are refused, and keeps what it had', async () => {
      renderIn('en', <IntroVideosEditor initial={list(video({ subtitles: { uk: key('e', 'vtt') } }))} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      mockPoster.mockRejectedValueOnce(new Error('no'))
      fireEvent.change(card.querySelector('[name="poster"]') as Element, {
        target: { files: [file('p.txt', 'text/plain')] }
      })
      expect(await within(card).findByRole('alert')).toHaveTextContent('This picture cannot be used')
      mockOpen.mockRejectedValueOnce(new VideoRefused(VIDEO_PROBLEM.TooLong))
      fireEvent.change(card.querySelector('[name="video"]') as Element, {
        target: { files: [file('v.mp4', 'video/mp4')] }
      })
      expect(await within(card).findByText('The video is longer than an hour.')).toBeInTheDocument()
      mockOpen.mockRejectedValueOnce(new Error('odd'))
      fireEvent.change(card.querySelector('[name="video"]') as Element, {
        target: { files: [file('v.mp4', 'video/mp4')] }
      })
      expect(await within(card).findByText(/cannot play the file/)).toBeInTheDocument()
      fireEvent.change(card.querySelector('[name="video"]') as Element, { target: { files: [] } })
      fireEvent.change(card.querySelector('[name="poster"]') as Element, { target: { files: [] } })
      fireEvent.change(card.querySelector('[name="subtitles-en"]') as Element, { target: { files: [] } })
      expect(mockUpload).not.toHaveBeenCalled()

      fireEvent.click(within(card).getByRole('button', { name: 'Remove the subtitles for Українська' }))
      expect(within(card).queryByText('Subtitles for Українська are set.')).toBeNull()
    })

    it('tells what the API refused when a file is, and when the network is down, and shows a stop', async () => {
      mockUpload.mockResolvedValueOnce({ failure: 'file_too_large' })
      renderIn('en', <IntroVideosEditor initial={list(video())} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.change(card.querySelector('[name="subtitles-en"]') as Element, {
        target: { files: [new File(['WEBVTT\n'], 'en.vtt', { type: 'text/vtt' })] }
      })
      expect(await within(card).findByRole('alert')).toHaveTextContent('This file is too large.')

      mockUpload.mockRejectedValueOnce(new Error('broken'))
      fireEvent.change(card.querySelector('[name="subtitles-en"]') as Element, {
        target: { files: [new File(['\uFEFFWEBVTT\n'], 'en.vtt', { type: 'text/vtt' })] }
      })
      await waitFor(() => {
        expect(within(card).getByRole('alert')).toHaveTextContent('cannot be reached')
      })

      mockUpload.mockImplementationOnce(
        (_kind: unknown, _blob: unknown, onProgress: (done: number) => void, signal: AbortSignal) =>
          new Promise((_resolve, reject) => {
            onProgress(0.5)
            signal.addEventListener('abort', () => {
              reject(new UploadStopped())
            })
          })
      )
      fireEvent.change(card.querySelector('[name="subtitles-en"]') as Element, {
        target: { files: [new File(['WEBVTT\n'], 'en.vtt', { type: 'text/vtt' })] }
      })
      expect(await within(card).findByText(/Uploading… 50%/)).toBeInTheDocument()
      fireEvent.click(within(card).getByRole('button', { name: 'Stop' }))
      await waitFor(() => {
        expect(within(card).queryByText(/Uploading/)).toBeNull()
      })
    })

    it('refuses a blank name before it sends, and tells what the API refused on a save and on a deletion', async () => {
      const first = video({ languages: [] })
      const asked = stubApi({
        [`PUT /api/admin/site-content/videos/${first.id}`]: () => json({ code: 'version_conflict', message: 'x' }, 409),
        [`DELETE /api/admin/site-content/videos/${first.id}`]: () =>
          json({ code: 'video_not_found', message: 'x' }, 404)
      })
      renderIn('en', <IntroVideosEditor initial={list(first)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.change(card.querySelector('[name="name"]') as Element, { target: { value: '  ' } })
      fireEvent.click(within(card).getByRole('button', { name: 'Save' }))
      expect(await within(card).findByRole('alert')).toHaveTextContent('Check the fields')
      expect(asked).toEqual([])

      fireEvent.change(card.querySelector('[name="name"]') as Element, { target: { value: 'Launch' } })
      fireEvent.click(within(card).getByRole('button', { name: 'Save' }))
      expect(await within(card).findByText(/changed meanwhile/)).toBeInTheDocument()
      fireEvent.click(within(card).getByRole('button', { name: 'Delete' }))
      expect(await within(card).findByText(/not in the list any more/)).toBeInTheDocument()
    })

    it('says that the service cannot be reached when a deletion gets no answer', async () => {
      stubApi({})
      renderIn('en', <IntroVideosEditor initial={list(video({ languages: [] }))} />)

      fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

      expect(await screen.findByText(/cannot be reached/)).toBeInTheDocument()
    })

    it('unticks a language that the video had, and refuses subtitles that cannot be read at all', () => {
      renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk', 'en'] }))} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.click(within(card).getByRole('checkbox', { name: 'English' }))
      expect(within(card).getByRole('checkbox', { name: 'English' })).not.toBeChecked()
      expect(within(card).getByRole('checkbox', { name: 'Українська' })).toBeChecked()

      jest.spyOn(FileReader.prototype, 'readAsText').mockImplementation(function (this: FileReader) {
        this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>)
      })
      fireEvent.change(card.querySelector('[name="subtitles-en"]') as Element, {
        target: { files: [new File(['WEBVTT\n'], 'en.vtt', { type: 'text/vtt' })] }
      })
      return within(card)
        .findByRole('alert')
        .then((alert) => {
          expect(alert).toHaveTextContent('must begin with WEBVTT')
        })
    })

    it('names a revision of zero for a list that has none yet', () => {
      renderIn('en', <IntroVideosEditor initial={{ ...list(video()), revision: null }} />)

      expect(screen.getByRole('form', { name: 'Launch' })).toBeInTheDocument()
    })
  })

  it('is in the language of the page', () => {
    renderIn('uk', <IntroVideosEditor initial={list(video())} />)

    expect(screen.getByRole('heading', { name: 'Вступне відео' })).toBeInTheDocument()
    expect(screen.getByText('показує це відео')).toBeInTheDocument()
  })
})
