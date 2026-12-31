// What a bot's configuration shows to the public and what it does not, level by level (I-193). The bots library reads a snapshot's settings through these
// lists (`publicSettingsOf` of the modules) and nothing else is shown: a field that a schema gets later is on neither list, and the test of the fields fails
// until it is put on one of them, so that nothing becomes public by accident. A level that holds no hidden field is shown whole.

/** The fields of each level of a configuration that are shown, and those that are hidden (none, but at the top). */
export const PUBLIC_FIELDS = {
  /** The configuration's own: the tags are shown beside the name, the rest of the hidden ones are the author's channels, their review and the kept templates. */
  configuration: {
    shown: [
      'description',
      'language',
      'timeZone',
      'topics',
      'include',
      'exclude',
      'languageNotes',
      'sources',
      'schedule',
      'lookBackHours',
      'itemLimit',
      'retention'
    ],
    hidden: ['tags', 'destinations', 'reviewBeforePublishing', 'reviewRules', 'keptTemplates']
  },
  topic: { shown: ['id', 'name', 'icon', 'note', 'itemLimit', 'parts', 'fixedItems'], hidden: [] },
  part: { shown: ['id', 'name'], hidden: [] },
  include: { shown: ['topicId', 'partId', 'words', 'queries'], hidden: [] },
  exclude: { shown: ['group', 'words'], hidden: [] },
  schedule: { shown: ['times'], hidden: [] },
  retention: { shown: ['enabled', 'days'], hidden: [] },
  apiItem: {
    shown: [
      'id',
      'weekdays',
      'position',
      'emoji',
      'text',
      'subject',
      'kind',
      'link',
      'label',
      'timeoutMs',
      'retries',
      'requests',
      'fields'
    ],
    hidden: []
  },
  searchItem: {
    shown: [
      'id',
      'weekdays',
      'position',
      'emoji',
      'text',
      'subject',
      'kind',
      'query',
      'description',
      'sources',
      'lookBackHours',
      'fields'
    ],
    hidden: []
  },
  request: { shown: ['id', 'method', 'url', 'query', 'body', 'headers'], hidden: [] },
  /** The fields of both kinds of items, whatever their type: the type decides which of them a field has. */
  field: {
    shown: [
      'name',
      'highlight',
      'type',
      'request',
      'path',
      'selector',
      'description',
      'min',
      'max',
      'decimals',
      'decimalComma',
      'maxLength',
      'format'
    ],
    hidden: []
  },
  template: {
    shown: ['header', 'subheader', 'summary', 'topic', 'topicNote', 'topicPart', 'item', 'footer', 'media'],
    hidden: []
  },
  line: { shown: ['text', 'style', 'upperCase'], hidden: [] },
  itemLine: { shown: ['text', 'style', 'upperCase', 'linked', 'emoji'], hidden: [] },
  footerLine: { shown: ['text', 'style', 'upperCase', 'prompt', 'fallback', 'maxLength'], hidden: [] },
  media: { shown: ['kind', 'url'], hidden: [] },
  botSources: { shown: ['sources', 'blocked', 'leaveOutRussia', 'outlets'], hidden: [] },
  outlets: { shown: ['minKeptRuns', 'maxAdded', 'findFeeds', 'addByItself', 'neverAdd'], hidden: [] },
  tavily: { shown: ['id', 'kind', 'enabled', 'maxCandidates', 'searchesPerRun', 'domains', 'language'], hidden: [] },
  tavilyLanguage: { shown: ['code', 'strict'], hidden: [] },
  googleNews: {
    shown: ['id', 'kind', 'enabled', 'maxCandidates', 'searchesPerRun', 'edition', 'url', 'requestSpacingMs'],
    hidden: []
  },
  bingNews: {
    shown: ['id', 'kind', 'enabled', 'maxCandidates', 'searchesPerRun', 'market', 'url'],
    hidden: []
  },
  edition: { shown: ['hl', 'gl', 'ceid'], hidden: [] },
  rss: { shown: ['id', 'kind', 'enabled', 'maxCandidates', 'feeds'], hidden: [] },
  feed: { shown: ['domain', 'url'], hidden: [] }
} as const satisfies Record<string, { readonly shown: readonly string[]; readonly hidden: readonly string[] }>

export type PublicLevel = keyof typeof PUBLIC_FIELDS

/** The value with the fields of its level that are shown, and none that are absent or hidden. */
export function shownOf<Value extends object>(level: PublicLevel, value: Value): Value {
  const fields: readonly string[] = PUBLIC_FIELDS[level].shown
  const entries = Object.entries(value).filter(([key, each]) => fields.includes(key) && each !== undefined)
  return Object.fromEntries(entries) as Value
}
