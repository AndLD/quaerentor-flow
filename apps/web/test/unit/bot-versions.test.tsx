import {
  type BotVersionDetail,
  type BotVersionPage,
  CHANGE_ITEM_KEY,
  VERSION_AREAS,
  VERSION_MAKER
} from '@quaerentor/contracts'
import { screen, within } from '@testing-library/react'
import { VersionDetail } from '../../src/components/bots/versions/version-detail'
import { VersionList } from '../../src/components/bots/versions/version-list'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'
import { BOT_ID } from './bot-fixture'
import { renderIn } from './render'

// The history of a bot's versions (I-204): the table, one version opened, and the words of every place and every line in every language.

const RUN = '00000000-0000-4000-8000-0000000000f1'
const at = '2026-12-26T10:00:00.000Z'

const page: BotVersionPage = {
  next: 3,
  versions: [
    { version: 5, at, maker: VERSION_MAKER.Service, first: false, areas: ['sources'], unreadable: false },
    { version: 4, at, maker: VERSION_MAKER.Admin, first: false, areas: ['limits', 'tags'], unreadable: false },
    { version: 3, at, maker: VERSION_MAKER.Unknown, first: false, areas: [], unreadable: true },
    { version: 2, at, maker: VERSION_MAKER.User, first: false, areas: [], unreadable: false },
    { version: 1, at, maker: VERSION_MAKER.Unknown, first: true, areas: [], unreadable: false }
  ]
}

const detail: BotVersionDetail = {
  version: 5,
  at,
  maker: VERSION_MAKER.Service,
  first: false,
  unreadable: false,
  areas: ['limits', 'name'],
  previous: 4,
  changes: [
    {
      area: 'limits',
      removed: [{ key: 'itemLimit', value: '30' }],
      added: [{ key: 'itemLimit', value: '12' }]
    },
    {
      area: 'requests',
      removed: [{ key: 'requestHeaders', value: 'Authorization', more: true }],
      added: [{ key: 'requestHeaders', value: 'Authorization', more: true }]
    },
    { area: 'name', removed: [], added: [] },
    { area: 'language', removed: [{ key: 'language', value: 'uk' }], added: [{ key: 'language', value: 'en' }] },
    { area: 'topics', removed: [], added: [], reordered: true }
  ],
  sites: {
    known: true,
    added: [
      { kind: 'outlet', address: 'found.example', private: false, runId: RUN },
      { kind: 'feed', address: 'https://own.example/rss?…', private: true, runId: null }
    ],
    removed: [{ kind: 'domain', address: 'gone.example', private: false, runId: null }]
  }
}

const hrefs = {
  versionHref: (version: number) => `/app/bots/${BOT_ID}/versions/${String(version)}`,
  olderHref: (after: number) => `/app/bots/${BOT_ID}/versions?after=${String(after)}`
}

describe('the table of a bot’s versions (I-204)', () => {
  it('lists the versions, newest first, with who made each and what it changed, and a way to the older ones', () => {
    renderIn('en', <VersionList page={page} timeZone="Europe/Kyiv" {...hrefs} />)

    const rows = within(screen.getByTestId('version-list')).getAllByRole('listitem')
    expect(rows).toHaveLength(5)
    expect(rows[0]).toHaveTextContent('Version 5')
    expect(rows[0]).toHaveTextContent('Made automatically')
    expect(rows[0]).toHaveTextContent('Changed: the sources')
    expect(rows[1]).toHaveTextContent('Made by an admin')
    expect(rows[1]).toHaveTextContent('Changed: the limits, the tags')
    expect(rows[2]).toHaveTextContent('cannot be read')
    expect(rows[3]).toHaveTextContent('Made by you')
    expect(rows[3]).toHaveTextContent('Nothing in the settings changed that this page can tell.')
    expect(rows[4]).toHaveTextContent('The first version of the bot.')
    expect(screen.getByRole('link', { name: 'Version 5' })).toHaveAttribute('href', `/en/app/bots/${BOT_ID}/versions/5`)
    expect(screen.getByRole('link', { name: 'Older versions' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/versions?after=3`
    )
  })

  it('does not claim to know who made a version from before the maker was kept', () => {
    renderIn('en', <VersionList page={page} timeZone="Europe/Kyiv" {...hrefs} />)

    const rows = within(screen.getByTestId('version-list')).getAllByRole('listitem')
    expect(rows[4]).toHaveTextContent('Who made it is not known')
    expect(rows[4]).not.toHaveTextContent('Made by you')
  })

  it('offers no older versions on the last page', () => {
    renderIn('en', <VersionList page={{ ...page, next: null }} timeZone="Europe/Kyiv" {...hrefs} />)

    expect(screen.queryByRole('link', { name: 'Older versions' })).toBeNull()
  })

  it.each([
    ['uk', 'Версія 5', 'Зроблено автоматично', 'Змінено: джерела', 'Старіші версії'],
    ['ru', 'Версия 5', 'Сделано автоматически', 'Изменено: источники', 'Более старые версии']
  ] as const)('is written in %s', (locale, version, maker, changed, older) => {
    renderIn(locale, <VersionList page={page} timeZone="Europe/Kyiv" {...hrefs} />)

    const first = within(screen.getByTestId('version-list')).getAllByRole('listitem')[0]
    expect(first).toHaveTextContent(version)
    expect(first).toHaveTextContent(maker)
    expect(first).toHaveTextContent(changed)
    expect(screen.getByRole('link', { name: older })).toBeInTheDocument()
  })
})

describe('one version opened (I-204)', () => {
  const show = (version: BotVersionDetail = detail, locale: 'en' | 'uk' | 'ru' = 'en'): void => {
    renderIn(
      locale,
      <VersionDetail
        version={version}
        timeZone="Europe/Kyiv"
        versionHref={hrefs.versionHref}
        runHref={(runId) => `/app/bots/${BOT_ID}/runs/${runId}`}
      />
    )
  }

  it('tells what each place was and is, and the language in words', () => {
    show()

    const limits = screen.getByTestId('version-change-limits')
    expect(limits).toHaveTextContent('Before')
    expect(limits).toHaveTextContent('At most 30 items in a post')
    expect(limits).toHaveTextContent('After')
    expect(limits).toHaveTextContent('At most 12 items in a post')
    expect(screen.getByTestId('version-change-language')).toHaveTextContent('Language: Українська')
    expect(screen.getByTestId('version-change-language')).toHaveTextContent('Language: English')
    expect(screen.getByTestId('version-change-name')).toHaveTextContent('details of it are not kept')
    expect(screen.getByTestId('version-change-topics')).toHaveTextContent('The same lines in another order.')
  })

  it('says that more of a request changed than is shown, and shows no value of it', () => {
    show()

    expect(screen.getByTestId('version-change-requests')).toHaveTextContent('values of requests are never shown')
  })

  it('names the sites that an automatic version added and took away, the run, and a private source marked so', () => {
    show()

    expect(
      screen.getByText('The service made this version by itself, because its runs found sites.')
    ).toBeInTheDocument()
    expect(screen.getByText('found.example', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'The run that found it' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/runs/${RUN}`
    )
    expect(screen.getByText('https://own.example/rss?…', { exact: false })).toHaveTextContent('(private source)')
    expect(screen.getByText('gone.example')).toBeInTheDocument()
  })

  it('links to the version before it', () => {
    show()

    expect(screen.getByRole('link', { name: 'The version before it: 4' })).toHaveAttribute(
      'href',
      `/en/app/bots/${BOT_ID}/versions/4`
    )
  })

  it('tells a first version, and says nothing of the sites of a version from before they were kept', () => {
    show({
      ...detail,
      version: 1,
      first: true,
      maker: VERSION_MAKER.Unknown,
      previous: null,
      changes: [],
      sites: { known: false, added: [], removed: [] }
    })

    expect(screen.getByText('This is the first version of the bot', { exact: false })).toBeInTheDocument()
    expect(screen.queryByTestId('version-changes')).toBeNull()
    expect(screen.queryByText('Sites added')).toBeNull()
  })

  it('tells a version from before the maker was kept without sites, and says so', () => {
    show({ ...detail, maker: VERSION_MAKER.Unknown, sites: { known: false, added: [], removed: [] } })

    expect(screen.getByText('Who made it is not known', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('before the sites were kept', { exact: false })).toBeInTheDocument()
  })

  it.each([
    ['uk', 'Було', 'Не більше 30 новин у дописі', 'Мова: Українська'],
    ['ru', 'Было', 'Не больше 30 новостей в посте', 'Язык: Українська']
  ] as const)('is written in %s', (locale, before, limit, language) => {
    show(detail, locale)

    const limits = screen.getByTestId('version-change-limits')
    expect(limits).toHaveTextContent(before)
    expect(limits).toHaveTextContent(limit)
    expect(screen.getByTestId('version-change-language')).toHaveTextContent(language)
  })
})

describe('the lines of a change (I-204)', () => {
  const show = (version: BotVersionDetail): void => {
    renderIn(
      'en',
      <VersionDetail
        version={version}
        timeZone="Europe/Kyiv"
        versionHref={hrefs.versionHref}
        runHref={(runId) => `/app/bots/${BOT_ID}/runs/${runId}`}
      />
    )
  }
  const base: BotVersionDetail = {
    ...detail,
    maker: VERSION_MAKER.User,
    previous: null,
    changes: [],
    sites: { known: true, added: [], removed: [] }
  }

  it('puts a code in words, marks a private feed and a line that has more, and says when nothing stood before or after', () => {
    show({
      ...base,
      changes: [
        {
          area: 'sources',
          removed: [],
          added: [{ key: 'feed', value: 'https://own.example/rss?…', private: true, more: true }]
        },
        {
          area: 'review',
          removed: [{ key: 'reviewAtEnd', value: 'drop' }],
          added: [{ key: 'reviewAtEnd', value: 'publish' }]
        },
        { area: 'language', removed: [], added: [{ key: 'language', value: 'xx' }] },
        {
          area: 'topics',
          removed: [{ key: 'topic', value: 'Old' }],
          added: [{ key: 'topic', value: 'New' }],
          reordered: true
        }
      ]
    })

    const sources = screen.getByTestId('version-change-sources')
    expect(sources).toHaveTextContent('Feed: https://own.example/rss?… (private source)')
    expect(sources).toHaveTextContent('values of requests are never shown')
    expect(sources).toHaveTextContent('nothing')
    expect(screen.getByTestId('version-change-review')).toHaveTextContent('At the end of the wait: the post is dropped')
    expect(screen.getByTestId('version-change-review')).toHaveTextContent(
      'At the end of the wait: the post is published'
    )
    expect(screen.getByTestId('version-change-language')).toHaveTextContent('Language: xx')
    expect(screen.getByTestId('version-change-topics')).toHaveTextContent('The same lines in another order.')
    expect(screen.queryByRole('link', { name: /The version before it/ })).toBeNull()
  })

  it('tells a version that cannot be read, and one that changed nothing that the page can tell', () => {
    show({ ...base, unreadable: true })
    expect(screen.getByText('cannot be read', { exact: false })).toBeInTheDocument()
  })

  it('says that nothing can be told of a version that only the sites changed or that changed nothing', () => {
    show(base)
    expect(screen.getByText('Nothing in the settings changed that this page can tell.')).toBeInTheDocument()
  })

  it('tells the sites of a version made by hand without a run', () => {
    show({
      ...base,
      sites: {
        known: true,
        added: [{ kind: 'domain', address: 'hand.example', private: false, runId: null }],
        removed: []
      }
    })

    expect(screen.getByText('hand.example')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'The run that found it' })).toBeNull()
    expect(screen.queryByText('Nothing in the settings changed that this page can tell.')).toBeNull()
  })
})

describe('the words of the history (I-204)', () => {
  const read = (locale: (typeof LOCALES)[number], path: string): unknown =>
    path
      .split('.')
      .reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], messages[locale])

  it.each(LOCALES)('has in %s the words of every place, every line and every maker', (locale) => {
    const missing = [
      ...VERSION_AREAS.map((area) => `BotVersions.area.${area}`),
      ...Object.values(CHANGE_ITEM_KEY).map((key) => `BotVersions.item.${key}`),
      ...[
        'makerUser',
        'makerAdmin',
        'makerService',
        'makerUnknown',
        'makerAdminNamed',
        'makerAdminUnnamed',
        'privateHidden'
      ].map((key) => `BotVersions.${key}`),
      ...['versionsLink', 'versionsTitle', 'versionsLead', 'versionsBack', 'versionTitle'].map(
        (key) => `AdminBots.${key}`
      ),
      'BotVersions.code.atEnd.drop',
      'BotVersions.code.atEnd.publish',
      'Bots.versions'
    ].filter((path) => typeof read(locale, path) !== 'string' || read(locale, path) === '')

    expect(missing).toEqual([])
  })

  it.each(LOCALES)('has no words in %s for a place or a line that does not exist', (locale) => {
    const areas = Object.keys(read(locale, 'BotVersions.area') as object).sort()
    const items = Object.keys(read(locale, 'BotVersions.item') as object).sort()

    expect(areas).toEqual([...VERSION_AREAS].sort())
    expect(items).toEqual(Object.values(CHANGE_ITEM_KEY).sort())
  })
})

describe('the history in the admin area (I-205)', () => {
  it('names an admin whose account is erased by their id', () => {
    renderIn(
      'en',
      <VersionList
        inAdminArea
        page={{
          next: null,
          versions: [
            {
              version: 2,
              at,
              maker: VERSION_MAKER.Admin,
              first: false,
              areas: [],
              unreadable: false,
              admin: { id: '00000000-0000-4000-8000-0000000000ad', email: null }
            }
          ]
        }}
        timeZone="Europe/Kyiv"
        versionHref={(version) => `/admin/bots/${BOT_ID}/versions/${String(version)}`}
        olderHref={(after) => `/admin/bots/${BOT_ID}/versions?after=${String(after)}`}
      />
    )

    expect(screen.getByRole('link', { name: '00000000-0000-4000-8000-0000000000ad' })).toBeInTheDocument()
  })

  const ADMIN = '00000000-0000-4000-8000-0000000000ad'
  const named = { id: ADMIN, email: 'ann-admin@example.com' }
  const adminPage = {
    next: null,
    versions: [
      {
        version: 3,
        at,
        maker: VERSION_MAKER.Admin,
        first: false,
        areas: ['sources' as const],
        unreadable: false,
        admin: named
      },
      {
        version: 2,
        at,
        maker: VERSION_MAKER.Admin,
        first: false,
        areas: ['sources' as const],
        unreadable: false,
        admin: null
      },
      { version: 1, at, maker: VERSION_MAKER.User, first: false, areas: [], unreadable: false, admin: null }
    ]
  }
  const adminHrefs = {
    versionHref: (version: number) => `/admin/bots/${BOT_ID}/versions/${String(version)}`,
    olderHref: (after: number) => `/admin/bots/${BOT_ID}/versions?after=${String(after)}`
  }

  it.each(['en', 'uk', 'ru'] as const)(
    'names the admin of an admin’s version, and says when the log does not, in %s',
    (locale) => {
      renderIn(locale, <VersionList inAdminArea page={adminPage} timeZone="Europe/Kyiv" {...adminHrefs} />)

      const rows = within(screen.getByTestId('version-list')).getAllByRole('listitem')
      const link = within(rows[0] as HTMLElement).getByRole('link', { name: 'ann-admin@example.com' })
      expect(link).toHaveAttribute('href', expect.stringContaining(`/admin/users/${ADMIN}`))
      expect(rows[0]).toHaveTextContent(messages[locale].BotVersions.makerAdminNamed)
      expect(rows[1]).toHaveTextContent(messages[locale].BotVersions.makerAdminUnnamed)
      expect(rows[2]).toHaveTextContent(messages[locale].BotVersions.makerUser)
    }
  )

  it('tells the user "an admin" and no more, even when the version carries the admin', () => {
    renderIn('en', <VersionList page={adminPage} timeZone="Europe/Kyiv" {...adminHrefs} />)

    const rows = within(screen.getByTestId('version-list')).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Made by an admin')
    expect(rows[0]).not.toHaveTextContent('ann-admin@example.com')
    expect(screen.queryByRole('link', { name: 'ann-admin@example.com' })).toBeNull()
  })

  it('says of a private source that there is one, and not where, and links no run to an admin who may not see runs', () => {
    renderIn(
      'en',
      <VersionDetail
        inAdminArea
        version={{
          ...detail,
          maker: VERSION_MAKER.Admin,
          admin: named,
          changes: [
            {
              area: 'sources',
              removed: [],
              added: [
                { key: 'feed', value: '', private: true },
                { key: 'feed', value: 'https://open.example/rss' }
              ]
            }
          ],
          sites: {
            known: true,
            added: [
              { kind: 'outlet', address: 'found.example', private: false, runId: RUN },
              { kind: 'feed', address: '', private: true, runId: RUN }
            ],
            removed: []
          }
        }}
        timeZone="Europe/Kyiv"
        versionHref={adminHrefs.versionHref}
        runHref={null}
      />
    )

    const changes = screen.getByTestId('version-changes')
    expect(within(changes).getAllByText(/its user keeps private: its address is not shown/)).toHaveLength(1)
    expect(changes).toHaveTextContent('Feed: https://open.example/rss')
    expect(changes).not.toHaveTextContent('(private source)')
    expect(screen.getAllByText(/its user keeps private: its address is not shown/)).toHaveLength(2)
    expect(screen.queryByRole('link', { name: 'The run that found it' })).toBeNull()
    expect(screen.getByRole('link', { name: 'ann-admin@example.com' })).toBeInTheDocument()
  })
})
