import { type BotConfiguration, FIXED_ITEM_KIND, type FixedItem } from '@quaerentor/contracts'
import { FixedItemKind, type FixedItemSettings } from '../../domain/fixed-item.js'

/** The fixed items of a bot's configuration, each with its topic, and each field of an API item with the request it reads. */
export function fixedItemsOf(configuration: BotConfiguration): FixedItemSettings[] {
  return configuration.topics.flatMap((topic) => topic.fixedItems.map((item) => settingsOf(item, topic.id)))
}

function settingsOf(item: FixedItem, topicId: string): FixedItemSettings {
  const shared = {
    id: item.id,
    topicId,
    position: item.position,
    text: item.text,
    subject: item.subject,
    ...(item.weekdays !== undefined && { weekdays: item.weekdays }),
    ...(item.emoji !== undefined && { emoji: item.emoji })
  }
  if (item.kind === FIXED_ITEM_KIND.Search) {
    const { query, description, sources, lookBackHours, fields } = item
    return { ...shared, kind: FixedItemKind.Search, query, description, sources, lookBackHours, fields }
  }
  const [first] = item.requests
  return {
    ...shared,
    kind: FixedItemKind.Api,
    link: item.link,
    label: item.label,
    requests: item.requests,
    // The schema lets a field leave out its request only when the item has one
    fields: item.fields.map(({ request, ...field }) => ({ ...field, request: request ?? first?.id ?? '' }))
  }
}
