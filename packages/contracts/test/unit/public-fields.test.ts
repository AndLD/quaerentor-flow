import {
  botConfigurationSchema,
  SNAPSHOT_SETTING_KEYS,
  snapshotSettingsSchema
} from '../../src/bots/bot-configuration.js'
import { apiFixedItemSchema, searchFixedItemSchema } from '../../src/bots/fixed-item-schema.js'
import { PUBLIC_FIELDS, type PublicLevel } from '../../src/bots/public-fields.js'
import { botSourcesSchema, sourceSchema } from '../../src/bots/sources-schema.js'
import { postTemplateSchema } from '../../src/bots/template-schema.js'

// A field that a schema gets later is on neither list of its level until someone puts it on one: the bots library shows what is on the list of the
// shown fields and nothing else, so nothing of a bot becomes public by accident (I-193).

const keys = (...shapes: Record<string, unknown>[]): string[] => [...new Set(shapes.flatMap(Object.keys))].sort()

const searchFieldOptions = searchFixedItemSchema.shape.fields.element.options
const apiFieldOptions = apiFixedItemSchema.shape.fields.element.options
const [tavily, googleNews, bingNews, rss] = sourceSchema.options
const template = postTemplateSchema.shape

/** What each level of a configuration holds now. */
const HELD: Record<PublicLevel, string[]> = {
  configuration: keys(botConfigurationSchema.shape),
  topic: keys(botConfigurationSchema.shape.topics.element.shape),
  part: keys(botConfigurationSchema.shape.topics.element.shape.parts.unwrap().element.shape),
  include: keys(botConfigurationSchema.shape.include.element.shape),
  exclude: keys(botConfigurationSchema.shape.exclude.unwrap().element.shape),
  schedule: keys(botConfigurationSchema.shape.schedule.shape),
  retention: keys(botConfigurationSchema.shape.retention.shape),
  apiItem: keys(apiFixedItemSchema.shape),
  searchItem: keys(searchFixedItemSchema.shape),
  request: keys(apiFixedItemSchema.shape.requests.element.shape),
  field: keys(...[...apiFieldOptions, ...searchFieldOptions].map(({ shape }) => shape)),
  template: keys(template),
  line: keys(template.header.shape),
  itemLine: keys(template.item.shape),
  footerLine: keys(template.footer.unwrap().element.shape),
  media: keys(template.media.unwrap().shape),
  botSources: keys(botSourcesSchema.shape),
  outlets: keys(botSourcesSchema.shape.outlets.unwrap().shape),
  tavily: keys(tavily.shape),
  tavilyLanguage: keys(tavily.shape.language.unwrap().shape),
  googleNews: keys(googleNews.shape),
  bingNews: keys(bingNews.shape),
  edition: keys(googleNews.shape.edition.shape),
  rss: keys(rss.shape),
  feed: keys(rss.shape.feeds.unwrap().element.shape)
}

describe('the fields of a bot that the bots library shows (I-193)', () => {
  it.each(Object.keys(PUBLIC_FIELDS) as PublicLevel[])(
    'has a decision for every field of %s: shown or hidden, and none that the schema lacks',
    (level) => {
      const decided = [...PUBLIC_FIELDS[level].shown, ...PUBLIC_FIELDS[level].hidden]

      expect([...decided].sort()).toEqual(HELD[level])
      expect(new Set(decided).size).toBe(decided.length)
    }
  )

  it('keeps the settings of a snapshot to the shown fields of the configuration, and its destinations to their templates', () => {
    expect(SNAPSHOT_SETTING_KEYS).toEqual(PUBLIC_FIELDS.configuration.shown)
    expect(keys(snapshotSettingsSchema.shape)).toEqual([...SNAPSHOT_SETTING_KEYS, 'templates'].sort())
  })

  it('hides the channels, the review, the tags and the kept templates of the configuration', () => {
    expect([...PUBLIC_FIELDS.configuration.hidden].sort()).toEqual(
      ['destinations', 'keptTemplates', 'reviewBeforePublishing', 'reviewRules', 'tags'].sort()
    )
  })
})
