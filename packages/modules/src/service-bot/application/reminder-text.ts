import { LEFT, type Stop } from './setup-stop.js'
import type { ReplyLanguage } from '../domain/incoming.js'

/** What is left, in the words of the reminder: the guide's steps are named as the guide names them. */
const WRITTEN_LEFT: Readonly<Record<'uk' | 'en' | 'ru', Readonly<Record<string, string>>>> = {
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
  ru: {
    [LEFT.Write]:
      'Вашего первого бота ещё нет: напишите предложение о том, что он должен постить, и через минуту он будет готов.',
    [LEFT.StartTest]: 'Бот создан, а его пробный запуск ждёт: это минута, и вы увидите настоящий пост.',
    [LEFT.SeePost]: 'Пробный запуск начат, а пост, который он написал, ждёт, чтобы вы его увидели.',
    [LEFT.Choose]:
      'Вы увидели свой первый пост. Измените бота и попробуйте ещё раз или подготовьте его к настоящей работе.',
    [LEFT.Where]:
      'Вы выбрали настоящую работу: скажите, куда отправлять посты: сюда, в этот чат, или в ваш собственный канал.',
    key: 'Бот почти готов к настоящей работе: ему нужен ваш ключ Gemini.',
    digest: 'Бот почти готов к настоящей работе: включите его дайджест в этот чат.',
    'telegram-bot': 'Бот почти готов к настоящей работе: для канала ему нужен собственный бот в Telegram.',
    channel: 'Бот почти готов к настоящей работе: подключите его к своему каналу.',
    post: 'Бот почти готов к настоящей работе: отправьте его первый пост в ваш канал.',
    schedule: 'Бот почти готов к настоящей работе: выберите расписание и включите его.'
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
const WRITTEN_ANY_STEP: Readonly<Record<'uk' | 'en' | 'ru', string>> = {
  en: 'Your bot is almost ready for real work: a step of the setup is waiting for you.',
  uk: 'Бот майже готовий до справжньої роботи: на вас чекає крок налаштування.',
  ru: 'Бот почти готов к настоящей работе: вас ждёт шаг настройки.'
}

const WRITTEN_GO_ON: Readonly<Record<'uk' | 'en' | 'ru', string>> = {
  en: 'Go on here:',
  uk: 'Продовжити тут:',
  ru: 'Продолжить здесь:'
}

const WRITTEN_STOP: Readonly<Record<'uk' | 'en' | 'ru', string>> = {
  en: 'To stop: send /stop here to leave this chat, or switch this reminder off in your notification settings:',
  uk: 'Щоб зупинити: надішліть /stop, щоб вийти з цього чату, або вимкніть це нагадування в налаштуваннях сповіщень:',
  ru: 'Чтобы остановить: отправьте /stop, чтобы выйти из этого чата, или отключите это напоминание в настройках уведомлений:'
}

/** The reminder in German (task 26.3): what is left, a step the list does not know, where to go on, and how to stop. */
const GERMAN_LEFT: Readonly<Record<string, string>> = {
  [LEFT.Write]:
    'Ihr erster Bot ist noch nicht erstellt: Schreiben Sie einen Satz darüber, was er veröffentlichen soll, und in einer Minute ist er erstellt.',
  [LEFT.StartTest]:
    'Ihr Bot ist erstellt, und sein Testlauf wartet: Er dauert eine Minute, und Sie sehen einen echten Beitrag.',
  [LEFT.SeePost]:
    'Ihr Testlauf wurde gestartet, und der Beitrag, den er geschrieben hat, wartet darauf, dass Sie ihn sehen.',
  [LEFT.Choose]:
    'Sie haben Ihren ersten Beitrag gesehen. Ändern Sie den Bot und versuchen Sie es erneut oder bereiten Sie ihn für die echte Arbeit vor.',
  [LEFT.Where]:
    'Sie haben die echte Arbeit gewählt: Sagen Sie, wohin die Beiträge gehen sollen, hierher in diesen Chat oder in einen eigenen Kanal.',
  key: 'Ihr Bot ist fast bereit für die echte Arbeit: Er braucht Ihren Gemini-Schlüssel.',
  digest: 'Ihr Bot ist fast bereit für die echte Arbeit: Schalten Sie seinen Digest in diesen Chat ein.',
  'telegram-bot':
    'Ihr Bot ist fast bereit für die echte Arbeit: Für Ihren Kanal braucht er einen eigenen Telegram-Bot.',
  channel: 'Ihr Bot ist fast bereit für die echte Arbeit: Verbinden Sie ihn mit Ihrem Kanal.',
  post: 'Ihr Bot ist fast bereit für die echte Arbeit: Senden Sie seinen ersten Beitrag in Ihren Kanal.',
  schedule: 'Ihr Bot ist fast bereit für die echte Arbeit: Wählen Sie seinen Zeitplan und schalten Sie ihn ein.'
}
const GERMAN_ANY_STEP = 'Ihr Bot ist fast bereit für die echte Arbeit: Ein Schritt der Einrichtung wartet auf Sie.'
const GERMAN_GO_ON = 'Hier weitermachen:'
const GERMAN_STOP =
  'Zum Beenden: Senden Sie /stop, um diesen Chat zu verlassen, oder schalten Sie diese Erinnerung in Ihren Einstellungen für Benachrichtigungen aus:'

// The reminder in French (task 26.2): «vous», a narrow no-break space (U+202F) before `:`
const FRENCH_LEFT: Readonly<Record<string, string>> = {
  [LEFT.Write]:
    'Votre premier bot n’est pas encore créé\u202f: écrivez une phrase sur ce qu’il doit publier, et il est créé en une minute.',
  [LEFT.StartTest]:
    'Votre bot est créé, et son exécution d’essai vous attend\u202f: cela prend une minute, et vous voyez une vraie publication.',
  [LEFT.SeePost]: 'Votre exécution d’essai a démarré, et la publication qu’elle a rédigée attend que vous la voyiez.',
  [LEFT.Choose]:
    'Vous avez vu votre première publication. Modifiez le bot et réessayez, ou préparez-le pour le vrai travail.',
  [LEFT.Where]:
    'Vous avez choisi le vrai travail\u202f: dites où les publications doivent aller, ici dans ce chat ou dans un canal à vous.',
  key: 'Votre bot est presque prêt pour le vrai travail\u202f: il lui faut votre clé Gemini.',
  digest: 'Votre bot est presque prêt pour le vrai travail\u202f: activez son résumé dans ce chat.',
  'telegram-bot':
    'Votre bot est presque prêt pour le vrai travail\u202f: il lui faut un bot Telegram à lui pour publier dans votre canal.',
  channel: 'Votre bot est presque prêt pour le vrai travail\u202f: reliez-le à votre canal.',
  post: 'Votre bot est presque prêt pour le vrai travail\u202f: envoyez sa première publication dans votre canal.',
  schedule: 'Votre bot est presque prêt pour le vrai travail\u202f: choisissez sa planification et mettez-le en marche.'
}
const FRENCH_ANY_STEP =
  'Votre bot est presque prêt pour le vrai travail\u202f: une étape de la configuration vous attend.'
const FRENCH_GO_ON = 'Continuer ici\u202f:'
const FRENCH_STOP =
  'Pour arrêter\u202f: envoyez /stop ici pour quitter ce chat, ou désactivez ce rappel dans vos paramètres de notifications\u202f:'

/** The reminder in Polish (task 26.4): what is left, in the words of the guide of the website. */
const POLISH_LEFT: Readonly<Record<string, string>> = {
  [LEFT.Write]:
    'Twojego pierwszego bota jeszcze nie ma: napisz zdanie o tym, co ma publikować, a za minutę będzie gotowy.',
  [LEFT.StartTest]: 'Bot jest utworzony, a jego uruchomienie próbne czeka: to minuta i zobaczysz prawdziwy post.',
  [LEFT.SeePost]: 'Uruchomienie próbne się rozpoczęło, a post, który napisało, czeka, aż go zobaczysz.',
  [LEFT.Choose]: 'Zobaczono Twój pierwszy post. Zmień bota i spróbuj ponownie albo przygotuj go do prawdziwej pracy.',
  [LEFT.Where]:
    'Wybrano prawdziwą pracę: powiedz, dokąd mają trafiać posty: tutaj, na ten czat, czy na Twój własny kanał.',
  key: 'Bot jest prawie gotowy do prawdziwej pracy: potrzebuje Twojego klucza Gemini.',
  digest: 'Bot jest prawie gotowy do prawdziwej pracy: włącz jego podsumowanie na ten czat.',
  'telegram-bot': 'Bot jest prawie gotowy do prawdziwej pracy: do kanału potrzebuje własnego bota w Telegramie.',
  channel: 'Bot jest prawie gotowy do prawdziwej pracy: połącz go ze swoim kanałem.',
  post: 'Bot jest prawie gotowy do prawdziwej pracy: wyślij jego pierwszy post na swój kanał.',
  schedule: 'Bot jest prawie gotowy do prawdziwej pracy: wybierz harmonogram i go włącz.'
}

const POLISH_ANY_STEP = 'Bot jest prawie gotowy do prawdziwej pracy: czeka na Ciebie krok konfiguracji.'
const POLISH_GO_ON = 'Przejdź dalej tutaj:'
const POLISH_STOP =
  'Aby przestać: wyślij /stop, aby opuścić ten czat, albo wyłącz to przypomnienie w ustawieniach powiadomień:'

// Tasks 26.2 (fr), 26.3 (de) and 26.4 (pl) each write their own line of the four tables below and put it in its own const; until then a language
// says it in English
const LEFT_TEXT: Readonly<Record<ReplyLanguage, Readonly<Record<string, string>>>> = {
  ...WRITTEN_LEFT,
  fr: FRENCH_LEFT,
  // de
  de: GERMAN_LEFT,
  pl: POLISH_LEFT
}

const ANY_STEP: Readonly<Record<ReplyLanguage, string>> = {
  ...WRITTEN_ANY_STEP,
  fr: FRENCH_ANY_STEP,
  // de
  de: GERMAN_ANY_STEP,
  pl: POLISH_ANY_STEP
}

const GO_ON: Readonly<Record<ReplyLanguage, string>> = {
  ...WRITTEN_GO_ON,
  fr: FRENCH_GO_ON,
  // de
  de: GERMAN_GO_ON,
  pl: POLISH_GO_ON
}

const STOP: Readonly<Record<ReplyLanguage, string>> = {
  ...WRITTEN_STOP,
  fr: FRENCH_STOP,
  // de
  de: GERMAN_STOP,
  pl: POLISH_STOP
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
