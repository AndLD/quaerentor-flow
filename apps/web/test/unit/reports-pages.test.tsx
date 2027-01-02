import type { Account, Report, ReportAllowance, ReportSummary } from '@quaerentor/contracts'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactNode } from 'react'
import { messages } from '../../src/i18n/messages'
import { PicturePicker } from '../../src/components/reports/picture-picker'
import { ReportProblemLink } from '../../src/components/reports/report-problem-link'
import NewReportPage from '../../src/app/[locale]/app/reports/new/page'
import ReportsPage from '../../src/app/[locale]/app/reports/page'
import ReportPage from '../../src/app/[locale]/app/reports/[reportId]/page'
import { readReport, readReportAllowance, readReports } from '../../src/lib/reports/read-reports'
import { renderIn } from './render'

const mockImage = jest.fn<Promise<string>, [Blob]>()
const mockGet = jest.fn<Promise<{ data?: unknown; response: { status: number } }>, [string]>()
const mockSupport = jest.fn<Promise<string | null>, []>()
const mockBot = jest.fn<Promise<{ bot: { name: string } } | null>, [string]>()

jest.mock('../../src/lib/avatar/avatar-image', () => ({ reportImageOf: (file: Blob) => mockImage(file) }))
jest.mock('../../src/lib/session/guards', () => ({ requireAccount: () => Promise.resolve(ann) }))
jest.mock('../../src/lib/legal/read-legal', () => ({ readSupportAddress: () => mockSupport() }))
jest.mock('../../src/lib/bots/read-bots', () => ({ readBot: (id: string) => mockBot(id) }))
jest.mock('../../src/lib/api/server-client', () => ({
  createServerApi: () => Promise.resolve({ GET: (path: string) => mockGet(path) })
}))
jest.mock('next-intl/server', () => ({
  getTranslations: (namespace: string) => {
    const { createTranslator } = jest.requireActual<typeof import('next-intl')>('next-intl')
    const { messages } = jest.requireActual<typeof import('../../src/i18n/messages')>('../../src/i18n/messages')
    return Promise.resolve(createTranslator({ locale: 'en', messages: messages.en, namespace: namespace as 'Reports' }))
  }
}))
jest.mock('next/navigation', () => ({
  usePathname: () => '/en/app/reports',
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }),
  notFound: () => {
    throw new Error('NOT_FOUND')
  }
}))

const ID = '00000000-0000-4000-8000-000000000001'
const BOT = '00000000-0000-4000-8000-0000000000b1'
const ann = { id: ID, email: 'ann@example.com', timeZone: 'Europe/Kyiv', access: 'active', eraseAt: null } as Account
const summary: ReportSummary = {
  id: ID,
  kind: 'problem',
  status: 'new',
  createdAt: '2027-01-02T10:00:00.000Z',
  updatedAt: '2027-01-02T10:00:00.000Z',
  title: 'The run fails',
  answered: false
}
const report = (rest: Partial<Report> = {}): Report => ({
  ...summary,
  page: '/app',
  browser: '',
  botId: null,
  runId: null,
  closedAt: null,
  reopenableUntil: null,
  messages: [{ id: ID, author: 'user', text: 'The run fails', createdAt: summary.createdAt, pictures: [] }],
  ...rest
})
const allowance: ReportAllowance = { left: 9, limit: 10, pictures: true }

/** A node in the provider, for a second render of the same tree. */
const inEnglish = (node: ReactNode): ReactNode => (
  <NextIntlClientProvider locale="en" messages={messages.en}>
    {node}
  </NextIntlClientProvider>
)

beforeEach(() => {
  mockGet.mockReset()
  mockSupport.mockResolvedValue(null)
  mockBot.mockResolvedValue(null)
})

describe('the pictures a person attaches (task 18.2)', () => {
  it('draws each chosen file again, shows it, lets it be taken away and stops at three', async () => {
    mockImage.mockResolvedValue('AAAA')
    const changes: string[][] = []
    const Harness = ({ pictures }: { pictures: string[] }): React.JSX.Element => (
      <PicturePicker
        pictures={pictures}
        disabled={false}
        onChange={(next) => changes.push(next)}
        onReading={() => undefined}
      />
    )
    const view = renderIn('en', <Harness pictures={[]} />)

    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['a'], 'a.png'), new File(['b'], 'b.png')] } })
    await waitFor(() => {
      expect(changes).toEqual([['AAAA', 'AAAA']])
    })

    view.rerender(inEnglish(<Harness pictures={['AAAA', 'BBBB']} />))
    expect(screen.getByAltText('Picture 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove picture 1' }))
    expect(changes.at(-1)).toEqual(['BBBB'])
    view.rerender(inEnglish(<Harness pictures={['AAAA', 'BBBB', 'CCCC']} />))
    expect(screen.queryByRole('button', { name: /Add pictures/ })).toBeNull()
    expect(screen.getByText('3 pictures is the most there is in one message.')).toBeInTheDocument()
  })

  it('takes a change with no file list as none, and holds the form while a picture is drawn', async () => {
    let done: (image: string) => void = () => undefined
    mockImage.mockReturnValue(new Promise((resolve) => (done = resolve)))
    const reading: boolean[] = []
    const changes: string[][] = []
    const view = renderIn(
      'en',
      <PicturePicker
        pictures={[]}
        disabled={false}
        onChange={(next) => changes.push(next)}
        onReading={(now) => reading.push(now)}
      />
    )
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement

    Object.defineProperty(input, 'files', { value: null, configurable: true })
    fireEvent.change(input)
    await waitFor(() => {
      expect(reading).toEqual([true, false])
    })
    expect(changes).toEqual([[]])

    Object.defineProperty(input, 'files', { value: [new File(['a'], 'a.png')], configurable: true })
    fireEvent.change(input)
    expect(reading.at(-1)).toBe(true)
    done('AAAA')
    await waitFor(() => {
      expect(reading.at(-1)).toBe(false)
    })
  })

  it('says so, and keeps what there was, when a file is no picture', async () => {
    mockImage.mockRejectedValue(new Error('no'))
    const changes: string[][] = []
    const view = renderIn(
      'en',
      <PicturePicker
        pictures={[]}
        disabled={false}
        onChange={(next) => changes.push(next)}
        onReading={() => undefined}
      />
    )

    fireEvent.change(view.container.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'x.txt')] }
    })

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('not a picture')
    })
    expect(changes).toEqual([])
  })
})

describe('"Report a problem" on the page of a bot and of a run (task 18.2)', () => {
  it('leads to the form with the page, the bot and the run in the address', () => {
    renderIn('en', <ReportProblemLink page="/app/bots/b/runs/r" botId={BOT} runId="r" />)
    const href = screen.getByRole('link', { name: 'Report a problem with this run' }).getAttribute('href') ?? ''
    expect(href).toBe(`/en/app/reports/new?from=%2Fapp%2Fbots%2Fb%2Fruns%2Fr&bot=${BOT}&run=r`)
  })

  it('names the bot when there is no run', () => {
    renderIn('en', <ReportProblemLink page="/app/bots/b" botId={BOT} />)
    expect(screen.getByRole('link', { name: 'Report a problem with this bot' }).getAttribute('href')).toContain('bot=')
  })
})

describe('the readers of the reports (task 18.2)', () => {
  it('read the list and the allowance, and a report that is not the person’s as none', async () => {
    mockGet.mockImplementation((path) => {
      if (path === '/support/reports')
        return Promise.resolve({ data: { reports: [summary] }, response: { status: 200 } })
      if (path === '/support/reports/allowance') return Promise.resolve({ data: allowance, response: { status: 200 } })
      return Promise.resolve({ response: { status: 404 } })
    })

    expect(await readReports()).toEqual([summary])
    expect(await readReportAllowance()).toEqual(allowance)
    expect(await readReport(ID)).toBeNull()
  })

  it('read one report', async () => {
    mockGet.mockResolvedValue({ data: report(), response: { status: 200 } })
    expect((await readReport(ID))?.title).toBe('The run fails')
  })
})

describe('the pages of the reports (task 18.2)', () => {
  const params = Promise.resolve({ locale: 'en' })
  const answers = (data: unknown): void => {
    mockGet.mockImplementation((path) =>
      path === '/support/reports/allowance'
        ? Promise.resolve({ data: allowance, response: { status: 200 } })
        : Promise.resolve({ data, response: { status: 200 } })
    )
  }

  it('lists the reports with the way to write one, and the address of support where there is one', async () => {
    answers({ reports: [summary] })
    mockSupport.mockResolvedValue('help@example.com')

    renderIn('en', await ReportsPage({ params }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My reports')
    expect(screen.getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', '/en/app/reports/new')
    expect(screen.getByRole('link', { name: 'The run fails' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'help@example.com' })).toHaveAttribute('href', 'mailto:help@example.com')
  })

  it('opens the form with the page of the link and the name of the bot, and with none where the bot is none', async () => {
    answers({ reports: [] })
    mockBot.mockResolvedValue({ bot: { name: 'News' } })

    renderIn(
      'en',
      await NewReportPage({
        params,
        searchParams: Promise.resolve({ from: '/app/bots/x?token=1', bot: BOT, run: 'not-an-id' })
      })
    )

    expect(screen.getByText('/app/bots/x')).toBeInTheDocument()
    expect(screen.getByText('News')).toBeInTheDocument()
    expect(screen.queryByText('Run')).toBeNull()
  })

  it('opens the form with no bot for a bot that the person has not', async () => {
    answers({ reports: [] })

    renderIn('en', await NewReportPage({ params, searchParams: Promise.resolve({ bot: BOT }) }))

    expect(screen.getByText('/app/reports')).toBeInTheDocument()
    expect(screen.queryByText('Bot')).toBeNull()
  })

  it('shows a report with its conversation and the form to write on', async () => {
    answers(report())

    renderIn('en', await ReportPage({ params: Promise.resolve({ locale: 'en', reportId: ID }) }))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('The run fails')
    expect(screen.getByLabelText('Your message')).toBeInTheDocument()
  })

  it('offers to open a report again within its days, and a new report after them', async () => {
    answers(report({ status: 'resolved', closedAt: summary.createdAt, reopenableUntil: '2027-01-16T10:00:00.000Z' }))
    renderIn('en', await ReportPage({ params: Promise.resolve({ locale: 'en', reportId: ID }) }))
    expect(screen.getByRole('button', { name: 'Open again' })).toBeInTheDocument()
    document.body.innerHTML = ''

    answers(report({ status: 'wont_fix', closedAt: summary.createdAt }))
    renderIn('en', await ReportPage({ params: Promise.resolve({ locale: 'en', reportId: ID }) }))
    expect(screen.getByRole('status')).toHaveTextContent('more than 14 days ago')
    expect(screen.getByRole('link', { name: 'Send a new report' })).toBeInTheDocument()
  })

  it('is not found for a report that is not the person’s', async () => {
    mockGet.mockImplementation((path) =>
      Promise.resolve(
        path === '/support/reports/allowance'
          ? { data: allowance, response: { status: 200 } }
          : { response: { status: 404 } }
      )
    )

    await expect(ReportPage({ params: Promise.resolve({ locale: 'en', reportId: ID }) })).rejects.toThrow('NOT_FOUND')
  })
})
