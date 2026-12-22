import { LEFT, type Stop } from './setup-stop.js'
import type { ReplyLanguage } from '../domain/incoming.js'

/** What is left, in the words of the reminder: the guide's steps are named as the guide names them. */
const LEFT_TEXT: Readonly<Record<ReplyLanguage, Readonly<Record<string, string>>>> = {
  en: {
    [LEFT.Write]:
      'Your first bot is not made yet: write a sentence about what it should post, and it is made in a minute.',
    [LEFT.StartTest]: 'Your bot is made, and its test run is waiting: it takes a minute, and you see a real post.',
    [LEFT.SeePost]: 'Your test run was started, and the post it wrote is waiting for you to see.',
    [LEFT.Choose]: 'You have seen your first post. Change the bot and try again, or prepare it for real work.',
    [LEFT.Where]: 'You chose real work: say where the posts should go, here in this chat or to a channel of your own.',
    key: 'Your bot is almost ready for real work: it needs your key of Gemini.',
    digest: 'Your bot is almost ready for real work: switch on its digest to this chat.',
    'telegram-bot':
      'Your bot is almost ready for real work: it needs a Telegram bot of its own to post to your channel.',
    channel: 'Your bot is almost ready for real work: connect it to your channel.',
    post: 'Your bot is almost ready for real work: send its first post to your channel.',
    schedule: 'Your bot is almost ready for real work: choose its schedule and switch it on.'
  },
  uk: {
    [LEFT.Write]:
      'Вашого першого бота ще не створено: напишіть речення про те, що він має постити, і за хвилину він буде готовий.',
    [LEFT.StartTest]: 'Бот створений, а його пробний запуск чекає: це хвилина, і ви побачите справжній допис.',
    [LEFT.SeePost]: 'Пробний запуск розпочато, а допис, який він написав, чекає, щоб ви його побачили.',
    [LEFT.Choose]:
      'Ви побачили свій перший допис. Змініть бота й спробуйте ще раз або підготуйте його до справжньої роботи.',
    [LEFT.Where]: 'Ви обрали справжню роботу: скажіть, куди слати дописи: сюди, у цей чат, чи в ваш власний канал.',
    key: 'Бот майже готовий до справжньої роботи: йому потрібен ваш ключ Gemini.',
    digest: 'Бот майже готовий до справжньої роботи: увімкніть його дайджест у цей чат.',
    'telegram-bot': 'Бот майже готовий до справжньої роботи: для каналу йому потрібен власний бот у Telegram.',
    channel: 'Бот майже готовий до справжньої роботи: підключіть його до свого каналу.',
    post: 'Бот майже готовий до справжньої роботи: надішліть його перший допис у ваш канал.',
    schedule: 'Бот майже готовий до справжньої роботи: оберіть розклад і увімкніть його.'
  }
}

/** What a step says that this list does not know: a step added to the guide, before its line is written. */
const ANY_STEP: Readonly<Record<ReplyLanguage, string>> = {
  en: 'Your bot is almost ready for real work: a step of the setup is waiting for you.',
  uk: 'Бот майже готовий до справжньої роботи: на вас чекає крок налаштування.'
}

const GO_ON: Readonly<Record<ReplyLanguage, string>> = { en: 'Go on here:', uk: 'Продовжити тут:' }

const STOP: Readonly<Record<ReplyLanguage, string>> = {
  en: 'To stop: send /stop here to leave this chat, or switch this reminder off in your notification settings:',
  uk: 'Щоб зупинити: надішліть /stop, щоб вийти з цього чату, або вимкніть це нагадування в налаштуваннях сповіщень:'
}

export const NOTIFICATION_SETTINGS_PATH = '/app/settings/notifications'

/** The reminder: what is left, the way to go on at that very step, and the way to stop. */
export function reminderText(stop: Stop, language: ReplyLanguage, siteUrl: string): string {
  const left = LEFT_TEXT[language][stop.step ?? stop.left] ?? ANY_STEP[language]
  const at = (path: string): string => `${siteUrl}/${language}${path}`
  return [left, `${GO_ON[language]} ${at(stop.path)}`, `${STOP[language]} ${at(NOTIFICATION_SETTINGS_PATH)}`].join(
    '\n\n'
  )
}
