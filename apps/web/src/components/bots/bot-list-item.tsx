import type { BotList, Run } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Link } from '@/i18n/navigation'
import { BotFacts } from './bot-facts'

/** One bot of a list: its name with a link to its page, and its facts, or a line that its settings cannot be read (I-179). */
export function BotListItem({
  bot,
  timeZone,
  lastRun
}: {
  bot: BotList['bots'][number]
  timeZone: string
  /** The newest run of the bot, for a list that tells its result: none yet (null), or not asked for (left out). */
  lastRun?: Run | null
}): JSX.Element {
  const t = useTranslations('Bots')
  return (
    <li className="grid min-w-0 gap-3 rounded-md border p-4 wrap-anywhere">
      <Link href={`/app/bots/${bot.id}`} data-selectable className="text-lg font-medium">
        {bot.name}
      </Link>
      {bot.unreadable === true ? (
        <p role="status" className="text-sm">
          {t('unreadable.inList')}
        </p>
      ) : (
        <BotFacts bot={bot} timeZone={timeZone} lastRun={lastRun} />
      )}
    </li>
  )
}
