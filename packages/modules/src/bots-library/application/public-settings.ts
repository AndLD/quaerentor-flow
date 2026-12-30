import {
  FIXED_ITEM_KIND,
  type PublicSettings,
  type PostTemplate,
  secretHostsOf,
  shownOf,
  SOURCE_KIND,
  type SnapshotSettings
} from '@quaerentor/contracts'
import type { PublicSource } from '../../library/index.js'
import { publicAddress } from './public-address.js'

// What the public sees of a bot's settings (I-193): every level is read through the lists of `PUBLIC_FIELDS` of the contracts, so a field that a schema
// gets later is shown only when it is put on the list of its level, and the test of the fields holds that. The texts are as their author typed them;
// the bot's own channels were taken out when the snapshot was made (`own-channels.ts`), and the settings hold the names of the secrets and never a value.

type Topic = SnapshotSettings['topics'][number]
type FixedItem = Topic['fixedItems'][number]
type Source = SnapshotSettings['sources']['sources'][number]

const templateOf = (template: PostTemplate): PostTemplate => ({
  ...shownOf('template', template),
  header: shownOf('line', template.header),
  ...(template.subheader && { subheader: shownOf('line', template.subheader) }),
  ...(template.summary && { summary: shownOf('line', template.summary) }),
  topic: shownOf('line', template.topic),
  ...(template.topicNote && { topicNote: shownOf('line', template.topicNote) }),
  topicPart: shownOf('line', template.topicPart),
  item: shownOf('itemLine', template.item),
  footer: template.footer.map((line) => shownOf('footerLine', line)),
  ...(template.media && { media: shownOf('media', template.media) })
})

function fixedItemOf(item: FixedItem): FixedItem {
  if (item.kind === FIXED_ITEM_KIND.Search) {
    return { ...shownOf('searchItem', item), fields: item.fields.map((field) => shownOf('field', field)) }
  }
  return {
    ...shownOf('apiItem', item),
    requests: item.requests.map((request) => shownOf('request', request)),
    fields: item.fields.map((field) => shownOf('field', field))
  }
}

const topicOf = (topic: Topic): Topic => ({
  ...shownOf('topic', topic),
  parts: topic.parts.map((part) => shownOf('part', part)),
  fixedItems: topic.fixedItems.map(fixedItemOf)
})

function sourceOf(source: Source): Source {
  switch (source.kind) {
    case SOURCE_KIND.Tavily:
      return {
        ...shownOf('tavily', source),
        ...(source.language && { language: shownOf('tavilyLanguage', source.language) })
      }
    case SOURCE_KIND.GoogleNewsRss:
      return { ...shownOf('googleNews', source), edition: shownOf('edition', source.edition) }
    case SOURCE_KIND.BingNewsRss:
      return shownOf('bingNews', source)
    case SOURCE_KIND.Rss:
      return { ...shownOf('rss', source), feeds: source.feeds.map((feed) => shownOf('feed', feed)) }
  }
}

/** The settings a bot shows: those of its snapshot as its author typed them, the names of its secrets with their hosts, and the sources that the library suggests. */
export function publicSettingsOf(settings: SnapshotSettings, sources: readonly PublicSource[]): PublicSettings {
  return {
    gathers: settings.description,
    topics: settings.topics.map(topicOf),
    include: settings.include.map((rule) => shownOf('include', rule)),
    exclude: settings.exclude.map((rule) => shownOf('exclude', rule)),
    languageNotes: [...settings.languageNotes],
    schedule: { ...shownOf('schedule', settings.schedule), timeZone: settings.timeZone },
    lookBackHours: settings.lookBackHours,
    itemLimit: settings.itemLimit,
    retention: shownOf('retention', settings.retention),
    templates: settings.templates.map(({ network, template }) => ({ network, template: templateOf(template) })),
    searchSources: {
      ...shownOf('botSources', settings.sources),
      sources: settings.sources.sources.map(sourceOf),
      outlets: shownOf('outlets', settings.sources.outlets)
    },
    secrets: secretHostsOf(settings).map(({ name, hosts }) => ({ name, hosts: [...hosts] })),
    sources: sources.map(({ kind, address, name, found }) => ({ kind, address: publicAddress(address), name, found }))
  }
}
