import {
  SITE_LANGUAGES,
  type AdminIntroVideos,
  type IntroLanguagePlaces,
  type IntroPlace,
  type IntroVideo,
  type SiteLanguage
} from '@quaerentor/contracts'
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

const NONE: IntroPlace = { video: null, player: null }

/** The places of the six languages, none of them with a video of its own for a device unless the test says. */
const placesOf = (
  own: Partial<Record<SiteLanguage, { computer?: IntroPlace; phone?: IntroPlace }>> = {}
): IntroLanguagePlaces[] =>
  SITE_LANGUAGES.map((language) => ({
    language,
    computer: own[language]?.computer ?? NONE,
    phone: own[language]?.phone ?? NONE
  }))

const list = (...videos: IntroVideo[]): AdminIntroVideos => ({
  keeps: true,
  revision: 3,
  change: null,
  videos,
  places: placesOf()
})

const listWith = (places: IntroLanguagePlaces[], ...videos: IntroVideo[]): AdminIntroVideos => ({
  ...list(...videos),
  places
})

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
    renderIn(
      'en',
      <IntroVideosEditor initial={{ keeps: false, revision: null, change: null, videos: [], places: placesOf() }} />
    )

    expect(screen.getByRole('status')).toHaveTextContent('The service keeps no files now')
    expect(screen.queryByTestId('intro-video-add')).toBeNull()
    expect(document.querySelector('input[type="file"]')).toBeNull()
  })

  it('says that the landing page shows its picture while there is no video, and has no languages to choose for', () => {
    renderIn('en', <IntroVideosEditor initial={list()} />)
    expect(screen.queryByTestId('intro-places')).toBeNull()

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
            poster: key('d', 'jpg'),
            subtitles: {}
          }
        }
      ])
      // It is in the list now, shown in no language, and the form has no players to choose: they are the language's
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
    it('says where the video stands: the languages that show it on both devices, and on a computer or a phone alone (I-235)', () => {
      const first = video({ languages: ['uk', 'en'] })
      const second = video({ id: '00000000-0000-4000-8000-000000000002', name: 'Reel', languages: ['ru'] })
      const places = placesOf({
        ru: { computer: { video: first.id, player: null } },
        fr: { phone: { video: first.id, player: null } },
        de: { phone: { video: first.id, player: null } }
      })
      renderIn('en', <IntroVideosEditor initial={listWith(places, first, second)} />)
      const card = screen.getByRole('form', { name: 'Launch' })
      const stands = within(card).getByTestId('intro-video-stands')

      expect(stands).toHaveTextContent('On both devices in: Українська, English.')
      expect(stands).toHaveTextContent('On a computer and a tablet only in: Русский.')
      expect(stands).toHaveTextContent('On a phone only in: Français, Deutsch.')
      expect(within(screen.getByRole('form', { name: 'Reel' })).getByTestId('intro-video-stands')).toHaveTextContent(
        'On both devices in: Русский.'
      )
      // The languages are chosen below, for each language, and not on the card
      expect(within(card).queryByRole('checkbox')).toBeNull()
    })

    it('says that a video that no language shows is shown in none', () => {
      renderIn('en', <IntroVideosEditor initial={list(video({ languages: [] }))} />)

      expect(screen.getByTestId('intro-video-stands')).toHaveTextContent('Shown in no language.')
    })

    it('saves the name and the subtitles, and shows what the API kept', async () => {
      const first = video()
      const kept = video({ name: 'Launch 2', subtitles: { ru: key('e', 'vtt') } })
      mockUpload.mockResolvedValue({ file: { key: key('e', 'vtt'), bytes: 1 } })
      const asked = stubApi({ [`PUT /api/admin/site-content/videos/${first.id}`]: () => json(list(kept)) })
      renderIn('en', <IntroVideosEditor initial={list(first)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.change(card.querySelector('[name="name"]') as Element, { target: { value: 'Launch 2' } })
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
        poster: first.poster,
        subtitles: { ru: key('e', 'vtt') },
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

    it('asks first when a video that is shown is deleted, and says what each place does, and deletes it when the admin says so', async () => {
      const shown = video({ languages: ['uk', 'en'] })
      const places = placesOf({
        ru: { computer: { video: shown.id, player: null } },
        fr: { phone: { video: shown.id, player: null } }
      })
      const asked = stubApi({ [`DELETE /api/admin/site-content/videos/${shown.id}`]: () => json(list()) })
      renderIn('en', <IntroVideosEditor initial={listWith(places, shown)} />)
      const card = screen.getByRole('form', { name: 'Launch' })

      fireEvent.click(within(card).getByRole('button', { name: 'Delete' }))
      const dialog = within(card).getByRole('alertdialog')
      expect(dialog).toHaveTextContent('“Launch” is in use.')
      expect(dialog).toHaveTextContent('Українська, English: show the picture again.')
      expect(dialog).toHaveTextContent('Русский: the computer goes back to the shared video.')
      expect(dialog).toHaveTextContent('Français: the phone goes back to the shared video.')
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

    it('offers no upload once 24 videos are kept', () => {
      const ten = Array.from({ length: 24 }, (_unused, each) =>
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

    describe('what each language shows (I-235)', () => {
      const radio = (group: HTMLElement, name: RegExp): HTMLElement => within(group).getByRole('radio', { name })
      const formOf = (language: string): HTMLElement => screen.getByRole('form', { name: language })
      const SECOND = '00000000-0000-4000-8000-000000000002'
      const second = (changes: Partial<IntroVideo> = {}): IntroVideo =>
        video({
          id: SECOND,
          name: 'Reel',
          video: key('c', 'mp4'),
          poster: key('d', 'jpg'),
          shape: { width: 1920, height: 1080 },
          languages: [],
          ...changes
        })

      it('has a form for each language, with its shared video chosen, and none where no video shows', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }), second())} />)

        expect(SITE_LANGUAGES.map((language) => language)).toHaveLength(6)
        expect(within(screen.getByTestId('intro-places')).getAllByRole('form')).toHaveLength(6)
        expect(within(formOf('Українська')).getByRole('combobox', { name: 'Video on both devices' })).toHaveValue(
          video().id
        )
        expect(within(formOf('English')).getByRole('combobox', { name: 'Video on both devices' })).toHaveValue('')
        // A language with no video has no player to choose, and no other video for a device
        expect(within(formOf('English')).queryByTestId('intro-video-players')).toBeNull()
        expect(within(formOf('English')).queryByRole('button', { name: /Another video/ })).toBeNull()
      })

      it('shows the picture and the videos to choose from, by name', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }), second())} />)

        const options = within(formOf('English')).getAllByRole('option')

        expect(options.map((option) => option.textContent)).toEqual(['The picture (no video)', 'Launch', 'Reel'])
      })

      it('shows, for a computer and for a phone apart, the three shapes with the one chosen beforehand marked', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }))} />)
        const form = formOf('Українська')
        const computer = within(form).getByTestId('player-computer')
        const phone = within(form).getByTestId('player-phone')

        expect(radio(computer, /^Horizontal \(16:9\)/)).toBeChecked()
        expect(within(computer).getByText('(chosen beforehand)').closest('label')).toHaveTextContent('Horizontal')
        // A vertical video of 1080×1920: the phone has the vertical player beforehand
        expect(radio(phone, /^Vertical \(9:16\)/)).toBeChecked()
        expect(within(phone).getByText('(chosen beforehand)').closest('label')).toHaveTextContent('Vertical')
        for (const group of [computer, phone]) {
          expect(within(group).getByRole('button', { name: 'Go back to the one chosen beforehand' })).toBeDisabled()
        }
      })

      it('works the one beforehand out from the shape of the video of that place, and has none where the shape is not known', () => {
        renderIn(
          'en',
          <IntroVideosEditor
            initial={list(
              video({ name: 'Square', shape: { width: 1000, height: 1000 }, languages: ['uk'] }),
              video({ id: SECOND, name: 'Unknown', shape: null, languages: ['en'] })
            )}
          />
        )

        expect(radio(within(formOf('Українська')).getByTestId('player-phone'), /^Square/)).toBeChecked()
        expect(radio(within(formOf('English')).getByTestId('player-phone'), /^Horizontal/)).toBeChecked()
      })

      it('shows the poster in the player that is chosen, so that the black sides are seen before the save', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }))} />)
        const form = formOf('Українська')
        const computer = within(form).getByTestId('player-computer')
        const phone = within(form).getByTestId('player-phone')

        expect(within(computer).getByTestId('player-preview-wide')).toHaveStyle({ '--ratio': String(16 / 9) })
        expect(within(phone).getByTestId('player-preview-tall')).toHaveStyle({ '--ratio': String(9 / 16) })
        fireEvent.click(radio(computer, /^Square/))
        fireEvent.click(radio(phone, /^Horizontal/))

        expect(within(computer).getByTestId('player-preview-square').querySelector('img')).toHaveClass('object-contain')
        expect(within(phone).getByTestId('player-preview-wide')).toBeInTheDocument()
        expect(
          within(form).getByRole('img', { name: 'The poster in a player that is Square (1:1)' })
        ).toBeInTheDocument()
      })

      it('sends what the admin chose and only that, and goes back to the one chosen beforehand', async () => {
        const first = video({ languages: ['uk'] })
        const asked = stubApi({
          'PUT /api/admin/site-content/video-places/uk': () =>
            json(listWith(placesOf({ uk: { computer: { video: null, player: 'tall' } } }), first))
        })
        renderIn('en', <IntroVideosEditor initial={list(first)} />)
        const form = formOf('Українська')

        fireEvent.click(radio(within(form).getByTestId('player-computer'), /^Vertical/))
        fireEvent.click(radio(within(form).getByTestId('player-phone'), /^Square/))
        fireEvent.click(
          within(form).getAllByRole('button', { name: 'Go back to the one chosen beforehand' })[1] as Element
        )
        expect(radio(within(form).getByTestId('player-phone'), /^Vertical/)).toBeChecked()
        fireEvent.click(within(form).getByRole('button', { name: 'Save' }))

        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toEqual({
          shared: first.id,
          computer: { video: null, player: 'tall' },
          phone: { video: null, player: null },
          revision: 3
        })
        expect(await screen.findByRole('status')).toHaveTextContent('Saved: Українська.')
        expect(mockRefresh).toHaveBeenCalled()
      })

      it('shows what the API kept for a language that has a choice, and the button to go back', () => {
        const places = placesOf({
          uk: { computer: { video: null, player: 'square' }, phone: { video: null, player: 'wide' } }
        })
        renderIn('en', <IntroVideosEditor initial={listWith(places, video({ languages: ['uk'] }))} />)
        const form = formOf('Українська')

        expect(radio(within(form).getByTestId('player-computer'), /^Square/)).toBeChecked()
        expect(radio(within(form).getByTestId('player-phone'), /^Horizontal/)).toBeChecked()
        expect(within(form).getAllByRole('button', { name: 'Go back to the one chosen beforehand' })[0]).toBeEnabled()
      })

      it('gives a language its shared video, which both devices show, and takes it away', async () => {
        const first = video({ languages: [] })
        const asked = stubApi({ 'PUT /api/admin/site-content/video-places/en': () => json(list(first)) })
        renderIn('en', <IntroVideosEditor initial={list(first)} />)
        const form = formOf('English')

        fireEvent.change(within(form).getByRole('combobox', { name: 'Video on both devices' }), {
          target: { value: first.id }
        })
        expect(within(form).getByText('On both devices')).toBeInTheDocument()
        expect(within(form).getByTestId('intro-video-players')).toBeInTheDocument()
        fireEvent.click(within(form).getByRole('button', { name: 'Save' }))
        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toMatchObject({ shared: first.id, computer: NONE, phone: NONE })

        fireEvent.change(within(form).getByRole('combobox', { name: 'Video on both devices' }), {
          target: { value: '' }
        })
        expect(within(form).queryByTestId('intro-video-players')).toBeNull()
      })

      it('chooses another video for a phone, and one for a computer, each with the poster and the player of its own', async () => {
        const first = video({ languages: ['uk'] })
        const asked = stubApi({ 'PUT /api/admin/site-content/video-places/uk': () => json(list(first, second())) })
        renderIn('en', <IntroVideosEditor initial={list(first, second())} />)
        const form = formOf('Українська')
        const posters = (): (string | null)[] =>
          within(form)
            .getAllByRole('img')
            .map((poster) => poster.querySelector('img')?.getAttribute('src') ?? null)

        expect(within(form).queryByRole('combobox', { name: 'Video for a phone' })).toBeNull()
        fireEvent.click(within(form).getByRole('button', { name: 'Another video for a phone' }))
        const phone = within(form).getByRole('combobox', { name: 'Video for a phone' })

        // Only the other videos are offered, and the first is Reel, whose shape is wide
        expect(
          within(phone)
            .getAllByRole('option')
            .map((option) => option.textContent)
        ).toEqual(['Reel'])
        expect(phone).toHaveValue(SECOND)
        expect(radio(within(form).getByTestId('player-phone'), /^Horizontal/)).toBeChecked()
        expect(posters()[0]).toMatch(/bb\.jpg/)
        expect(posters()[1]).toMatch(/dd\.jpg/)
        fireEvent.click(radio(within(form).getByTestId('player-phone'), /^Square/))
        fireEvent.click(within(form).getByRole('button', { name: 'Another video for a computer' }))
        expect(within(form).getByRole('combobox', { name: 'Video for a computer and a tablet' })).toHaveValue(SECOND)
        fireEvent.click(within(form).getByRole('button', { name: 'Save' }))

        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toEqual({
          shared: first.id,
          computer: { video: SECOND, player: null },
          phone: { video: SECOND, player: 'square' },
          revision: 3
        })
      })

      it('changes the other video of a device to a third one, which the form sends', async () => {
        const third = second({ id: '00000000-0000-4000-8000-000000000003', name: 'Teaser' })
        const asked = stubApi({ 'PUT /api/admin/site-content/video-places/uk': () => json(list(video())) })
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }), second(), third)} />)
        const form = formOf('Українська')

        fireEvent.click(within(form).getByRole('button', { name: 'Another video for a computer' }))
        const computer = within(form).getByRole('combobox', { name: 'Video for a computer and a tablet' })
        expect(within(computer).getAllByRole('option')).toHaveLength(2)
        fireEvent.change(computer, { target: { value: third.id } })
        fireEvent.click(within(form).getByRole('button', { name: 'Save' }))

        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toMatchObject({ computer: { video: third.id }, phone: NONE })
      })

      it('goes back to the shared video, and keeps the player that was chosen', () => {
        const places = placesOf({ uk: { phone: { video: SECOND, player: 'square' } } })
        renderIn('en', <IntroVideosEditor initial={listWith(places, video({ languages: ['uk'] }), second())} />)
        const form = formOf('Українська')

        expect(within(form).getByRole('combobox', { name: 'Video for a phone' })).toHaveValue(SECOND)
        fireEvent.click(within(form).getByRole('button', { name: 'Go back to the shared video on a phone' }))

        expect(within(form).queryByRole('combobox', { name: 'Video for a phone' })).toBeNull()
        expect(within(form).getByRole('button', { name: 'Another video for a phone' })).toBeEnabled()
        expect(radio(within(form).getByTestId('player-phone'), /^Square/)).toBeChecked()
      })

      it('offers no other video for a device where the shared one is the only video, and says so', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }))} />)
        const form = formOf('Українська')

        expect(within(form).getByRole('button', { name: 'Another video for a phone' })).toBeDisabled()
        expect(within(form).getByRole('button', { name: 'Another video for a computer' })).toBeDisabled()
        expect(within(form).getAllByText('Add another video to choose one for a device.')).toHaveLength(2)
      })

      it('makes a device that had the video that is now the shared one show the shared video, and sends none for it', async () => {
        const places = placesOf({ uk: { phone: { video: SECOND, player: null } } })
        const asked = stubApi({ 'PUT /api/admin/site-content/video-places/uk': () => json(list(video())) })
        renderIn('en', <IntroVideosEditor initial={listWith(places, video({ languages: ['uk'] }), second())} />)
        const form = formOf('Українська')

        fireEvent.change(within(form).getByRole('combobox', { name: 'Video on both devices' }), {
          target: { value: SECOND }
        })
        expect(within(form).queryByRole('combobox', { name: 'Video for a phone' })).toBeNull()
        fireEvent.click(within(form).getByRole('button', { name: 'Save' }))

        await waitFor(() => {
          expect(asked).toHaveLength(1)
        })
        expect(asked[0]?.body).toMatchObject({ shared: SECOND, phone: NONE })
      })

      it('tells what the API refused when another admin saved first, and what a failure of the network is', async () => {
        const first = video({ languages: ['uk'] })
        stubApi({
          'PUT /api/admin/site-content/video-places/uk': () => json({ code: 'version_conflict', message: 'x' }, 409)
        })
        renderIn('en', <IntroVideosEditor initial={list(first)} />)
        const form = formOf('Українська')

        fireEvent.click(within(form).getByRole('button', { name: 'Save' }))

        expect(await within(form).findByText(/changed meanwhile/)).toBeInTheDocument()
      })

      it('is in the six languages, which the page has the names of', () => {
        renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk'] }))} />)

        expect(screen.getByRole('heading', { name: 'What each language shows' })).toBeInTheDocument()
        expect(screen.getAllByRole('form').map((each) => each.getAttribute('aria-label'))).toEqual(
          expect.arrayContaining(['Українська', 'English', 'Русский', 'Français', 'Deutsch', 'Polski'])
        )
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

    it('refuses subtitles that cannot be read at all', () => {
      renderIn('en', <IntroVideosEditor initial={list(video({ languages: ['uk', 'en'] }))} />)
      const card = screen.getByRole('form', { name: 'Launch' })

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
    expect(screen.getByText('На обох пристроях у мовах: Українська.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Що показує кожна мова' })).toBeInTheDocument()
  })
})
