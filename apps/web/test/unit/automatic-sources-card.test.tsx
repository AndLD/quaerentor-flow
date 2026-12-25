import type { AutomaticSources } from '@quaerentor/contracts'
import { screen } from '@testing-library/react'
import { AutomaticSourcesCard } from '../../src/components/bots/sources/automatic-sources-card'
import { BOT_ID } from './bot-fixture'
import { renderIn } from './render'

const RUN = '00000000-0000-4000-8000-0000000000f1'
const automatic: AutomaticSources = {
  changes: [
    {
      version: 4,
      at: '2026-12-25T10:00:00.000Z',
      added: [],
      removed: [{ kind: 'outlet', address: 'gone.example' }]
    },
    {
      version: 3,
      at: '2026-12-24T09:30:00.000Z',
      added: [
        { kind: 'outlet', address: 'one.example', runId: RUN },
        { kind: 'outlet', address: 'two.example', runId: RUN }
      ],
      removed: []
    }
  ]
}

describe('the sources that the service added to a bot by itself (I-202)', () => {
  it('names the sites of each version and the run that found them, newest first', () => {
    renderIn('en', <AutomaticSourcesCard botId={BOT_ID} automatic={automatic} timeZone="Europe/Kyiv" />)

    const list = screen.getByTestId('automatic-sources')
    const [newest, older] = Array.from(list.querySelectorAll('li'))
    expect(screen.getByRole('heading', { name: 'Sources added automatically' })).toBeInTheDocument()
    expect(newest).toHaveTextContent('Version 4, Dec 25, 2026')
    expect(newest).toHaveTextContent('Site taken away: gone.example')
    expect(older).toHaveTextContent('Version 3')
    expect(older).toHaveTextContent('Sites added: one.example, two.example')
    // The two sites of one run are told with one link to it
    expect(older?.querySelectorAll('a')).toHaveLength(1)
    expect(older?.querySelector('a')).toHaveAttribute('href', `/en/app/bots/${BOT_ID}/runs/${RUN}`)
    expect(newest?.querySelectorAll('a')).toHaveLength(0)
  })

  it('says nothing while the service has added or taken away nothing', () => {
    renderIn('en', <AutomaticSourcesCard botId={BOT_ID} automatic={{ changes: [] }} timeZone="Europe/Kyiv" />)

    expect(screen.queryByTestId('automatic-sources')).toBeNull()
  })

  it.each([
    ['uk', 'Джерела, додані автоматично', 'Додано сайти: one.example, two.example', 'Прибрано сайт: gone.example'],
    [
      'ru',
      'Источники, добавленные автоматически',
      'Добавлены сайты: one.example, two.example',
      'Убран сайт: gone.example'
    ]
  ] as const)('is written in %s', (locale, title, added, removed) => {
    renderIn(locale, <AutomaticSourcesCard botId={BOT_ID} automatic={automatic} timeZone="Europe/Kyiv" />)

    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getByTestId('automatic-sources')).toHaveTextContent(added)
    expect(screen.getByTestId('automatic-sources')).toHaveTextContent(removed)
  })
})
