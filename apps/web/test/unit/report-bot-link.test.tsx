import { screen } from '@testing-library/react'
import { ReportBotLink } from '../../src/components/bots-library/report-bot-link'
import { renderIn } from './render'

const ID = '00000000-0000-4000-8000-0000000000b1'

describe('the way to report a public bot (task 25.9)', () => {
  it.each([
    ['en', 'Report this bot', 'Report of a bot of the bots library'],
    ['uk', 'Поскаржитися на бота', 'Скарга на бота з бібліотеки ботів'],
    ['ru', 'Пожаловаться на бота', 'Жалоба на бота из библиотеки ботов']
  ] as const)('is a link to the service’s email in %s, with the bot named in its subject', (locale, words, subject) => {
    renderIn(locale, <ReportBotLink botId={ID} contactEmail="owner@example.com" />)

    const link = screen.getByRole('link', { name: words })
    expect(link).toHaveAttribute('href', `mailto:owner@example.com?subject=${encodeURIComponent(`${subject}: ${ID}`)}`)
  })

  it('leads to the terms of use, which say how to write, where the deployment names no email', () => {
    renderIn('en', <ReportBotLink botId={ID} contactEmail={null} />)

    expect(screen.getByRole('link', { name: 'Report this bot' })).toHaveAttribute('href', '/en/terms')
  })
})
