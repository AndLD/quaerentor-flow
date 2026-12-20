import { destinationSchema, SOURCE_KIND, telegramTargetOf } from '@quaerentor/contracts'
import type { LegacyData } from '../domain/legacy-data.js'
import { channelsOf } from './legacy-configuration.js'

/** The names of the copy's own values, as the owner's file holds them (docs/operations/owner-preparation.md). */
export const COPY_NAMES = {
  channel: 'COPY_TELEGRAM_CHANNEL',
  botToken: 'COPY_TELEGRAM_BOT_TOKEN',
  geminiKey: 'COPY_GEMINI_API_KEY',
  tavilyKey: 'COPY_TAVILY_API_KEY'
} as const

/** What the copy of the bot has of its own: nothing of these may be 0.1.0's, but the key of Tavily. */
export interface CopyValues {
  readonly channel: string
  readonly botToken: string
  readonly geminiKey: string
  /** Empty when the copy has no Tavily. */
  readonly tavilyKey: string
}

/** The copy is not made, and nothing is written: each problem says what is wrong and what to do. */
export class CopyRefused extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`The copy is refused and nothing is written:\n${problems.map((problem) => `  - ${problem}`).join('\n')}`)
    this.name = 'CopyRefused'
  }
}

const REQUIRED = ['channel', 'botToken', 'geminiKey'] as const

/** The copy's values among those of the owner's file; refused when one that the copy needs is absent. */
export function copyValuesOf(values: Readonly<Record<string, string>>): CopyValues {
  const of = (name: keyof typeof COPY_NAMES): string => values[COPY_NAMES[name]] ?? ''
  const absent = REQUIRED.filter((name) => of(name) === '')
  if (absent.length > 0) {
    throw new CopyRefused(absent.map((name) => `${COPY_NAMES[name]} has no value in the file of the copy`))
  }
  if (!destinationSchema.shape.channel.safeParse(of('channel')).success) {
    // The value is not repeated: what stands here by mistake may be a secret
    throw new CopyRefused([
      `${COPY_NAMES.channel} must be a channel's id, such as -1001234567890, or its @username; a topic of a group after a slash`
    ])
  }
  return { channel: of('channel'), botToken: of('botToken'), geminiKey: of('geminiKey'), tavilyKey: of('tavilyKey') }
}

/** A bot's own id, the part of its token before the colon: a new token of the same bot keeps it. */
const botIdOf = (token: string): string => token.split(':')[0] ?? ''

/** The topic of a place in a chat; the General topic (1), which 0.1.0's form of an address took, is the chat itself. */
export const topicOf = (address: string): number | undefined => {
  const { topic } = telegramTargetOf(address.trim())
  return topic === 1 ? undefined : topic
}

/** A place as the environments write it: the chat and its topic, so that another topic of the same group is another channel. */
const nameOfChat = (address: string): string =>
  `${telegramTargetOf(address.trim()).chat.toLowerCase()}/${String(topicOf(address) ?? '')}`

/** What the text of the two environments alone shows to be 0.1.0's; Telegram is asked after, as one chat has two names. */
export function sharedWith(data: LegacyData, copy: CopyValues): string[] {
  const { environment } = data
  const problems: string[] = []
  if ((environment['PUBLISHER_BOT_TOKEN'] ?? '') === '' || channelsOf(data).length === 0) {
    problems.push(
      'the export of 0.1.0 lacks PUBLISHER_BOT_TOKEN or TELEGRAM_CHANNELS, so the copy cannot be checked against them'
    )
  }
  const chats = [...channelsOf(data), environment['ADMIN_CHAT_ID'] ?? ''].map(nameOfChat)
  if (chats.includes(nameOfChat(copy.channel))) {
    problems.push(`${COPY_NAMES.channel} is a chat of 0.1.0: the copy needs a test channel of its own`)
  }
  const bots = [environment['PUBLISHER_BOT_TOKEN'], environment['ADMIN_BOT_TOKEN']].map((token) => botIdOf(token ?? ''))
  if (bots.includes(botIdOf(copy.botToken))) {
    problems.push(`${COPY_NAMES.botToken} is a bot of 0.1.0: the copy needs a Telegram bot of its own`)
  }
  if (copy.geminiKey === environment['GEMINI_API_KEY']) {
    problems.push(
      `${COPY_NAMES.geminiKey} is the key of 0.1.0, whose limits the copy would share: make one in another Google project`
    )
  }
  return problems
}

const sourceIds = (data: LegacyData): { readonly id: string; readonly kind: string }[] => {
  const file = data.files.sources as { readonly sources?: readonly Record<string, unknown>[] } | null
  return (file?.sources ?? []).map((source) => ({ id: String(source['id']), kind: String(source['kind']) }))
}

/** The switches of the sources of a copy without Tavily: Tavily off, Google News and the feeds on. */
function withoutTavily(data: LegacyData): Record<string, boolean> {
  const sources = sourceIds(data)
  if (!sources.some(({ kind }) => kind !== SOURCE_KIND.Tavily)) {
    throw new CopyRefused([`without ${COPY_NAMES.tavilyKey} the copy has no source to search: give it the key`])
  }
  return Object.fromEntries(sources.map(({ id, kind }) => [id, kind !== SOURCE_KIND.Tavily]))
}

/**
 * The data of 0.1.0 as the copy takes it: its configuration and its history, with the copy's channel, bot and keys in place of 0.1.0's,
 * and paused, so that it has no schedule of its own until the owner resumes it.
 */
export function copyOf(data: LegacyData, copy: CopyValues): LegacyData {
  return {
    ...data,
    environment: {
      ...data.environment,
      TELEGRAM_CHANNELS: copy.channel,
      PUBLISHER_BOT_TOKEN: copy.botToken,
      GEMINI_API_KEY: copy.geminiKey,
      TAVILY_API_KEY: copy.tavilyKey
    },
    settings: {
      ...data.settings,
      schedulePaused: true,
      sourceSwitches: {
        ...data.settings.sourceSwitches,
        ...(copy.tavilyKey === '' ? withoutTavily(data) : {})
      }
    }
  }
}
