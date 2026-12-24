import { API_KEY_PROVIDER, type Bot, DESTINATION_MODE, RUN_STATE } from '@quaerentor/contracts'
import { channelsOf, isDigest } from '@/lib/bots/digest'
import { readRuns } from '@/lib/bots/read-runs'
import { readBotKeys, readKeys } from '@/lib/keys/read-keys'
import { readTelegramBots } from '@/lib/telegram/read-telegram-bots'
import type { GuideFacts } from './steps'

/** What the service has checked of the visitor and of a bot, which decides what the guide to real work has left. */
export async function readGuideFacts(bot: Bot): Promise<GuideFacts> {
  const [keys, ownKeys, telegram, runs] = await Promise.all([
    readKeys(),
    readBotKeys(bot.id),
    readTelegramBots().catch(() => null),
    readRuns(bot.id)
  ])
  const { destinations } = bot.configuration
  const channels = channelsOf(destinations).filter(({ mode }) => mode !== DESTINATION_MODE.Off)
  const channel = channels.some(({ id }) => bot.tokens.some(({ destinationId }) => destinationId === id))
  return {
    // The bot's own key of Gemini serves the step as the account's does (I-188)
    geminiKey: [...keys, ...ownKeys].some(({ provider }) => provider === API_KEY_PROVIDER.Gemini),
    telegramBot: channel || (telegram?.bots.length ?? 0) > 0,
    channel,
    digest: destinations.some((destination) => isDigest(destination) && destination.mode !== DESTINATION_MODE.Off),
    // The runs that 0.1.1 left in a copied bot are published and have no delivery: only a post that the service sent counts
    postSent: (runs ?? []).some(({ state, delivered }) => state === RUN_STATE.Published && delivered === true),
    switchedOn: bot.nextRunAt !== undefined
  }
}
