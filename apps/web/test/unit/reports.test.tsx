import { fireEvent, screen, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { renderToString } from 'react-dom/server'
import { messages } from '../../src/i18n/messages'
import { ReplyForm } from '../../src/components/reports/reply-form'
import { ReportConversation } from '../../src/components/reports/report-conversation'
import { ReportForm } from '../../src/components/reports/report-form'
import { ReportsList } from '../../src/components/reports/reports-list'
import { fittedSize } from '../../src/lib/avatar/avatar-image'
import { browserOf, reportPageOf } from '../../src/lib/reports/report-context'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const mockRouter = { push: jest.fn(), replace: jest.fn(), refresh: jest.fn(), prefetch: jest.fn() }

jest.mock('next/navigation', () => ({ usePathname: () => '/en/app/reports', useRouter: () => mockRouter }))

const ID = '00000000-0000-4000-8000-000000000001'
const context = { page: '/app/bots/x', botId: null, botName: null, runId: null }
const SECRET = 'my key is AIzaSyA1234567890abcdefghijklmnopqrstuv'

const reportOf = (text: string): Record<string, unknown> => ({
  id: ID,
  kind: 'problem',
  status: 'new',
  createdAt: '2027-01-02T10:00:00.000Z',
  updatedAt: '2027-01-02T10:00:00.000Z',
  title: text,
  answered: false,
  page: '/app/bots/x',
  browser: 'Firefox 131 on Linux',
  botId: null,
  runId: null,
  closedAt: null,
  reopenableUntil: null,
  messages: []
})

describe('the words a report carries about the page and the browser (task 18.2)', () => {
  it('keeps the path of the page and nothing else: no query, no address, no language', () => {
    expect(reportPageOf('/app/bots/123/runs/456')).toBe('/app/bots/123/runs/456')
    expect(reportPageOf('/app/keys?token=secret#x')).toBe('/app/keys')
    expect(reportPageOf('https://evil.example/app')).toBe('/app/reports')
    expect(reportPageOf('//evil.example')).toBe('/app/reports')
    expect(reportPageOf('/app/<script>')).toBe('/app/reports')
    expect(reportPageOf(undefined)).toBe('/app/reports')
  })

  it('names the browser and the system in a few words, and nothing of the rest of the user agent', () => {
    expect(browserOf('Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0')).toBe(
      'Firefox 131 on Linux'
    )
    expect(
      browserOf(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
      )
    ).toBe('Safari 17 on macOS')
    expect(
      browserOf(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
      )
    ).toBe('Edge 131 on Windows')
    expect(browserOf('curl/8.0')).toBe('')
    expect(browserOf('Mozilla/5.0 (X11; Linux x86_64) Gecko')).toBe('Browser on Linux')
    expect(browserOf('Firefox/131.0')).toBe('Firefox 131')
  })

  it('fits a picture to its longer side, in its proportions, and never makes it larger', () => {
    expect(fittedSize(1600, 800, 800)).toEqual({ width: 800, height: 400 })
    expect(fittedSize(600, 1200, 800)).toEqual({ width: 400, height: 800 })
    expect(fittedSize(300, 200, 800)).toEqual({ width: 300, height: 200 })
  })
})

describe('the form "Report a problem" (task 18.2)', () => {
  it('sends the kind, the text and the context it lists, and leads to the conversation', async () => {
    const asked = stubApi({ 'POST /api/support/reports': () => json(reportOf('The run fails')) })
    renderIn('en', <ReportForm context={context} left={10} pictures />)

    expect(screen.getByText('/app/bots/x')).toBeInTheDocument()
    expect(screen.getByText(/within 3 working days/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('What is it about'), { target: { value: 'idea' } })
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'The run fails' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({
      body: {
        kind: 'idea',
        text: 'The run fails',
        pictures: [],
        context: { page: '/app/bots/x', botId: null, runId: null }
      }
    })
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/en/app/reports/${ID}`)
    })
  })

  it('warns at once of a text that looks like a key, and sends nothing while it is there', () => {
    const asked = stubApi({})
    renderIn('en', <ReportForm context={context} left={10} pictures />)

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: SECRET } })
    expect(screen.getByText(/looks like a key or a token/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(screen.getByRole('alert')).toHaveTextContent('The message was not sent')
    expect(asked).toEqual([])
  })

  it('names the bot and the run that the page was opened for, and sends their ids', async () => {
    const asked = stubApi({ 'POST /api/support/reports': () => json(reportOf('It fails')) })
    const run = '00000000-0000-4000-8000-0000000000aa'
    renderIn(
      'en',
      <ReportForm context={{ page: '/app/bots/b/runs/r', botId: ID, botName: 'News', runId: run }} left={10} pictures />
    )

    expect(screen.getByText('News')).toBeInTheDocument()
    expect(screen.getByText(run)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'It fails' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ body: { context: { botId: ID, runId: run } } })
  })

  it('says so, in the words of the person, when the API refuses the day’s limit, and when the pictures cannot be kept', async () => {
    stubApi({
      'POST /api/support/reports': () => json({ code: 'reports_used', message: 'used' }, 429)
    })
    renderIn('en', <ReportForm context={context} left={0} pictures={false} />)

    expect(screen.getByRole('status')).toHaveTextContent('Try again tomorrow')
    expect(screen.getByText('Pictures cannot be attached now.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'One more' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('most reports there are in a day')
    })
  })
})

describe('the form in a page that the server draws first', () => {
  it('names no browser until the page is in the person’s own', () => {
    const html = renderToString(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <ReportForm context={context} left={10} pictures />
      </NextIntlClientProvider>
    )
    expect(html).toContain('/app/bots/x')
    expect(html).not.toContain('Browser')
  })
})

describe('the conversation of a report and the answer to it (task 18.2)', () => {
  it('shows the user’s messages as theirs and the answers as the support’s, naming no admin, with the pictures as links', () => {
    renderIn(
      'en',
      <ReportConversation
        timeZone="Europe/Kyiv"
        messages={[
          {
            id: ID,
            author: 'user',
            text: 'The run fails',
            createdAt: '2027-01-02T10:00:00.000Z',
            pictures: [{ url: '/api/files/support/a.jpg' }]
          },
          {
            id: '00000000-0000-4000-8000-000000000002',
            author: 'admin',
            text: 'We are looking',
            createdAt: '2027-01-02T11:00:00.000Z',
            pictures: []
          }
        ]}
      />
    )

    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByText('You')).toBeInTheDocument()
    expect(screen.getByText('Support')).toBeInTheDocument()
    expect(screen.getByAltText('Picture 1').closest('a')).toHaveAttribute('href', '/api/files/support/a.jpg')
  })

  it('lists the reports with their status and the mark of an answer that waits', () => {
    renderIn(
      'en',
      <ReportsList
        timeZone="Europe/Kyiv"
        reports={[
          {
            id: ID,
            kind: 'idea',
            status: 'in_progress',
            createdAt: '2027-01-02T10:00:00.000Z',
            updatedAt: '2027-01-02T10:00:00.000Z',
            title: 'A wish',
            answered: true
          }
        ]}
      />
    )

    expect(screen.getByRole('link', { name: 'A wish' })).toHaveAttribute('href', `/en/app/reports/${ID}`)
    expect(screen.getByText('In progress')).toBeInTheDocument()
    expect(screen.getByText('There is an answer')).toBeInTheDocument()
  })

  it('sends a message to an open report as it is, and warns of a key first', async () => {
    const asked = stubApi({ [`POST /api/support/reports/${ID}/messages`]: () => json(reportOf('The run fails')) })
    renderIn('en', <ReplyForm reportId={ID} reopens={false} pictures={false} />)

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: SECRET } })
    expect(screen.getByText(/looks like a key or a token/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByRole('alert')).toHaveTextContent('The message was not sent')
    expect(asked).toEqual([])

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'More' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(screen.queryByRole('button', { name: /Add pictures/ })).toBeNull()
  })

  it('writes one more message, and opens a closed report again with the words that say so', async () => {
    const asked = stubApi({ [`POST /api/support/reports/${ID}/messages`]: () => json(reportOf('The run fails')) })
    renderIn('en', <ReplyForm reportId={ID} reopens pictures />)

    expect(screen.getByText('One more message opens the report again.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Open this report again'), { target: { value: 'It is back' } })
    fireEvent.click(screen.getByRole('button', { name: 'Open again' }))

    await waitFor(() => {
      expect(asked).toHaveLength(1)
    })
    expect(asked[0]).toMatchObject({ body: { text: 'It is back', pictures: [] } })
    await waitFor(() => {
      expect(mockRouter.refresh).toHaveBeenCalled()
    })
  })
})
