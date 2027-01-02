import { isOfferedLanguage } from '@quaerentor/contracts'
import { NOTIFICATION_KIND as K, type NotificationKind } from '@quaerentor/kernel'
import { FRENCH_TITLES } from './email-titles-fr.js'
import { GERMAN_TITLES } from './email-titles-de.js'
import { POLISH_TITLES } from './email-titles-pl.js'

/** The languages of the emails, as of the website (the contracts' `BotLanguage`, in the same order). */
export const EMAIL_LANGUAGES = ['uk', 'en', 'ru', 'fr', 'de', 'pl'] as const
export type EmailLanguage = (typeof EMAIL_LANGUAGES)[number]

/** The language of an email for a person whose account says `language`: that one when the emails know it and it is offered, else English. */
export const emailLanguageOf = (language: string): EmailLanguage =>
  EMAIL_LANGUAGES.find((known) => known === language && isOfferedLanguage(known)) ?? 'en'

/** The languages whose titles are all written here, kind by kind. */
type WrittenLanguage = 'uk' | 'en' | 'ru'

/**
 * What each kind says in an email's subject and first line, in each of the languages written here (the same words as the website's list). The
 * titles of French, German and Polish are each in a file of their own (`email-titles-fr.ts`, `-de`, `-pl`), written by tasks 26.2, 26.3 and 26.4.
 */
export const TITLES: Readonly<Record<NotificationKind, Readonly<Record<WrittenLanguage, string>>>> = {
  [K.PostPublished]: { en: 'A post is published', uk: 'Допис опубліковано', ru: 'Пост опубликован' },
  [K.RunFailed]: { en: 'A run failed', uk: 'Запуск не вдався', ru: 'Запуск не удался' },
  [K.PostRejected]: {
    en: 'A post was left out by the language check',
    uk: 'Допис не пройшов перевірку мови',
    ru: 'Пост не прошёл проверку языка'
  },
  [K.PostNotDelivered]: {
    en: 'A post reached no destination',
    uk: 'Допис не дійшов нікуди',
    ru: 'Пост никуда не дошёл'
  },
  [K.PostPartlyDelivered]: {
    en: 'A post reached a channel only in part',
    uk: 'Пост дійшов до каналу лише частково',
    ru: 'Пост дошёл до канала лишь частично'
  },
  [K.PostResent]: {
    en: 'The result of sending a post again',
    uk: 'Результат повторного надсилання допису',
    ru: 'Результат повторной отправки поста'
  },
  [K.PostTakenDown]: {
    en: 'The result of taking a post down',
    uk: 'Результат вилучення допису з каналів',
    ru: 'Результат удаления поста из каналов'
  },
  [K.RunCleared]: {
    en: 'The result of clearing a run',
    uk: 'Результат очищення запуску',
    ru: 'Результат очистки запуска'
  },
  [K.PostAwaitsReview]: {
    en: 'A post waits for your review',
    uk: 'Допис чекає на вашу перевірку',
    ru: 'Пост ждёт вашей проверки'
  },
  [K.BotPaused]: {
    en: 'A bot is paused after repeated failures',
    uk: 'Бота призупинено після кількох невдач поспіль',
    ru: 'Бот приостановлен после нескольких неудач подряд'
  },
  [K.BotPausedNoChat]: {
    en: 'A bot is paused: its private chat was left',
    uk: 'Бота призупинено: приватний чат залишено',
    ru: 'Бот приостановлен: личный чат покинут'
  },
  [K.RunsUsedUp]: {
    en: 'The runs of the last 24 hours are used up',
    uk: 'Запуски за останні 24 години вичерпано',
    ru: 'Запуски за последние 24 часа исчерпаны'
  },
  [K.TestPossible]: {
    en: 'You can test your bot now',
    uk: 'Тепер можна протестувати бота',
    ru: 'Теперь можно протестировать бота'
  },
  [K.BotLibraryBlocked]: {
    en: 'A bot of yours is removed from the bots library',
    uk: 'Вашого бота прибрано з бібліотеки ботів',
    ru: 'Вашего бота убрали из библиотеки ботов'
  },
  [K.BotLibraryUnblocked]: {
    en: 'A bot of yours may be in the bots library again',
    uk: 'Ваш бот знову може бути в бібліотеці ботів',
    ru: 'Ваш бот снова может быть в библиотеке ботов'
  },
  [K.BotLibraryApproved]: {
    en: 'A bot of yours is approved and is in the bots library',
    uk: 'Вашого бота схвалено, він у бібліотеці ботів',
    ru: 'Вашего бота одобрили, он в библиотеке ботов'
  },
  [K.BotLibraryRejected]: {
    en: 'A bot of yours was not approved for the bots library',
    uk: 'Вашого бота не схвалено для бібліотеки ботів',
    ru: 'Вашего бота не одобрили для библиотеки ботов'
  },
  [K.BotLibraryPromoted]: {
    en: 'A bot of yours is recommended in the bots library',
    uk: 'Вашого бота рекомендовано в бібліотеці ботів',
    ru: 'Ваш бот рекомендован в библиотеке ботов'
  },
  [K.BotLibraryOnLanding]: {
    en: 'A bot of yours was chosen for the landing page',
    uk: 'Вашого бота обрано для головної сторінки',
    ru: 'Ваш бот выбран для главной страницы'
  },
  [K.BotTokenLost]: {
    en: 'A bot’s token or its rights in a channel are lost',
    uk: 'Втрачено токен бота або його права в каналі',
    ru: 'Утрачен токен бота или его права в канале'
  },
  [K.DigestsWaiting]: {
    en: 'Your digests wait: Telegram does not take the service’s bot now. A channel with a bot of your own still works',
    uk: 'Ваші дайджести чекають: Telegram зараз не приймає бота сервісу. Канал із власним ботом працює як завжди',
    ru: 'Ваши дайджесты ждут: Telegram сейчас не принимает бота сервиса. Канал с собственным ботом работает как обычно'
  },
  [K.ApiKeyFailing]: { en: 'Your API key is failing', uk: 'Ваш API-ключ не працює', ru: 'Ваш API-ключ не работает' },
  [K.SourceStopped]: {
    en: 'A source stopped working',
    uk: 'Джерело перестало працювати',
    ru: 'Источник перестал работать'
  },
  [K.SourceApproved]: {
    en: 'Your source is approved for the library',
    uk: 'Ваше джерело додано до бібліотеки',
    ru: 'Ваш источник добавлен в библиотеку'
  },
  [K.SourceRejected]: {
    en: 'Your source is rejected for the library',
    uk: 'Ваше джерело не прийнято до бібліотеки',
    ru: 'Ваш источник не принят в библиотеку'
  },
  [K.LimitsChanged]: {
    en: 'An admin changed your limits',
    uk: 'Адміністратор змінив ваші ліміти',
    ru: 'Администратор изменил ваши лимиты'
  },
  [K.AccountBlocked]: {
    en: 'Your account is blocked',
    uk: 'Ваш обліковий запис заблоковано',
    ru: 'Ваш аккаунт заблокирован'
  },
  [K.AccountUnblocked]: {
    en: 'Your account is unblocked',
    uk: 'Ваш обліковий запис розблоковано',
    ru: 'Ваш аккаунт разблокирован'
  },
  [K.DeletionScheduled]: {
    en: 'The deletion of your account is scheduled',
    uk: 'Заплановано видалення вашого облікового запису',
    ru: 'Запланировано удаление вашего аккаунта'
  },
  [K.DeletionReminder]: {
    en: 'Your account will be erased soon',
    uk: 'Ваш обліковий запис скоро буде стерто',
    ru: 'Ваш аккаунт скоро будет стёрт'
  },
  [K.PublishRightTaken]: {
    en: 'You can no longer publish bots to the bots library',
    uk: 'Ви більше не можете публікувати ботів у бібліотеці ботів',
    ru: 'Вы больше не можете публиковать ботов в библиотеке ботов'
  },
  [K.PublishRightGiven]: {
    en: 'You can publish bots to the bots library again',
    uk: 'Ви знову можете публікувати ботів у бібліотеці ботів',
    ru: 'Вы снова можете публиковать ботов в библиотеке ботов'
  },
  [K.DeletionCancelled]: {
    en: 'The deletion of your account is cancelled',
    uk: 'Видалення вашого облікового запису скасовано',
    ru: 'Удаление вашего аккаунта отменено'
  },
  [K.TrialEnding]: {
    en: 'Your trial of Pro ends in 3 days',
    uk: 'Ваш пробний період Pro закінчується за 3 дні',
    ru: 'Ваш пробный период Pro заканчивается через 3 дня'
  },
  [K.TrialLastDay]: {
    en: 'Your trial of Pro ends today',
    uk: 'Ваш пробний період Pro закінчується сьогодні',
    ru: 'Ваш пробный период Pro заканчивается сегодня'
  },
  [K.PlanChoice]: {
    en: 'Your plan became smaller: choose what stays active',
    uk: 'Ваш тариф став меншим: оберіть, що лишається активним',
    ru: 'Ваш тариф стал меньше: выберите, что остаётся активным'
  },
  [K.DataExportReady]: {
    en: 'Your data export is ready',
    uk: 'Експорт ваших даних готовий',
    ru: 'Экспорт ваших данных готов'
  },
  [K.TermsChanged]: {
    en: 'The terms, the privacy policy or the cookie notice changed',
    uk: 'Змінилися умови користування, політика приватності або сповіщення про cookie',
    ru: 'Изменились условия использования, политика конфиденциальности или уведомление о cookie'
  },
  [K.TermsChangeCancelled]: {
    en: 'A change of the terms, the privacy policy or the cookie notice is cancelled',
    uk: 'Зміну умов користування, політики приватності або сповіщення про cookie скасовано',
    ru: 'Изменение условий использования, политики конфиденциальности или уведомления о cookie отменено'
  },
  [K.ProblemReplied]: {
    en: 'There is a reply to your problem',
    uk: 'Є відповідь на ваше повідомлення про проблему',
    ru: 'Есть ответ на ваше сообщение о проблеме'
  },
  [K.ReportStatusChanged]: {
    en: 'The status of your report changed',
    uk: 'Змінився статус вашого звернення',
    ru: 'Изменился статус вашего обращения'
  },
  [K.SetupReminder]: {
    en: 'A reminder in Telegram to finish your setup',
    uk: 'Нагадування в Telegram завершити налаштування',
    ru: 'Напоминание в Telegram завершить настройку'
  },
  [K.PaymentFailed]: {
    en: 'A payment for your plan failed: change your card',
    uk: 'Платіж за ваш план не пройшов: змініть картку',
    ru: 'Платёж за ваш план не прошёл: смените карту'
  },
  [K.PlanRenewed]: {
    en: 'Your plan is renewed',
    uk: 'Ваш план продовжено',
    ru: 'Ваш план продлён'
  },
  [K.PlanEnded]: {
    en: 'Your paid plan has ended',
    uk: 'Ваш платний план завершився',
    ru: 'Ваш платный план закончился'
  },
  [K.NewDeviceSignIn]: {
    en: 'A sign-in from a new device',
    uk: 'Вхід із нового пристрою',
    ru: 'Вход с нового устройства'
  },
  [K.PasswordChanged]: { en: 'Your password is changed', uk: 'Ваш пароль змінено', ru: 'Ваш пароль изменён' },
  [K.EmailChanged]: {
    en: 'Your email is changed',
    uk: 'Вашу електронну пошту змінено',
    ru: 'Ваша электронная почта изменена'
  },
  [K.MfaEnabled]: {
    en: 'Multi-factor sign-in is on',
    uk: 'Багатофакторний вхід увімкнено',
    ru: 'Многофакторный вход включён'
  },
  [K.MfaDisabled]: {
    en: 'Multi-factor sign-in is off',
    uk: 'Багатофакторний вхід вимкнено',
    ru: 'Многофакторный вход отключён'
  },
  [K.GoogleLinked]: { en: 'Google is linked', uk: 'Google під’єднано', ru: 'Google подключён' },
  [K.GoogleUnlinked]: { en: 'Google is unlinked', uk: 'Google від’єднано', ru: 'Google отключён' },
  [K.SignedOutEverywhere]: {
    en: 'You are signed out everywhere',
    uk: 'Ви вийшли на всіх пристроях',
    ru: 'Вы вышли на всех устройствах'
  },
  [K.BotInvitation]: {
    en: 'An invitation to a shared bot',
    uk: 'Запрошення до спільного бота',
    ru: 'Приглашение в общий бот'
  },
  [K.BotInvitationAnswered]: {
    en: 'Your invitation is answered',
    uk: 'На ваше запрошення відповіли',
    ru: 'На ваше приглашение ответили'
  },
  [K.BotAccessChanged]: {
    en: 'Your access to a shared bot changed',
    uk: 'Ваш доступ до спільного бота змінився',
    ru: 'Ваш доступ к общему боту изменился'
  },
  [K.BotManagerActed]: {
    en: 'A manager changed one of your bots',
    uk: 'Менеджер змінив одного з ваших ботів',
    ru: 'Менеджер изменил одного из ваших ботов'
  },
  [K.MaintenanceAnnounced]: {
    en: 'Maintenance is announced',
    uk: 'Оголошено технічні роботи',
    ru: 'Объявлены технические работы'
  },
  [K.MaintenanceStarted]: {
    en: 'Maintenance started',
    uk: 'Технічні роботи почалися',
    ru: 'Технические работы начались'
  },
  [K.MaintenanceEnded]: {
    en: 'Maintenance ended',
    uk: 'Технічні роботи завершено',
    ru: 'Технические работы завершены'
  },
  [K.MaintenanceCancelled]: {
    en: 'Maintenance is cancelled',
    uk: 'Технічні роботи скасовано',
    ru: 'Технические работы отменены'
  },
  [K.AdminNotice]: { en: 'A notice from the service', uk: 'Повідомлення від сервісу', ru: 'Уведомление от сервиса' },
  [K.BotAwaitsLibraryReview]: {
    en: 'A bot waits for your review before the bots library',
    uk: 'Бот чекає на вашу перевірку перед бібліотекою ботів',
    ru: 'Бот ждёт вашей проверки перед библиотекой ботов'
  },
  [K.PlacedBotChanged]: {
    en: 'A bot that you promoted or put on the landing page was changed',
    uk: 'Бота, якого ви рекомендували або обрали для головної сторінки, змінено',
    ru: 'Бот, которого вы рекомендовали или выбрали для главной страницы, изменён'
  },
  [K.UserJoined]: {
    en: 'A new user joined',
    uk: 'Приєднався новий користувач',
    ru: 'Присоединился новый пользователь'
  },
  [K.WaitlistJoined]: {
    en: 'A person joined the waiting list',
    uk: 'Нова людина в списку очікування',
    ru: 'Новый человек в списке ожидания'
  },
  [K.UserCapReached]: {
    en: 'The cap of users is reached',
    uk: 'Досягнуто межі кількості користувачів',
    ru: 'Достигнут лимит числа пользователей'
  },
  [K.RunsFailingInARow]: {
    en: 'Scheduled runs of a bot fail in a row',
    uk: 'Запуски бота за розкладом не вдаються поспіль',
    ru: 'Запуски бота по расписанию не удаются подряд'
  },
  [K.SourceFailing]: { en: 'A source is failing', uk: 'Джерело не працює', ru: 'Источник не работает' },
  [K.JobsPilingUp]: {
    en: 'Failed jobs are piling up',
    uk: 'Накопичуються невдалі завдання',
    ru: 'Накапливаются неудавшиеся задачи'
  },
  [K.Incident]: { en: 'An incident', uk: 'Інцидент', ru: 'Инцидент' },
  [K.ReportCreated]: { en: 'A new report', uk: 'Нове звернення', ru: 'Новое обращение' },
  [K.FreeTierNearLimit]: {
    en: 'A free tier is near its limit',
    uk: 'Безкоштовний тариф майже вичерпано',
    ru: 'Бесплатный тариф почти исчерпан'
  },
  [K.ResourceNearLimit]: {
    en: 'A resource is near its limit',
    uk: 'Ресурс майже вичерпано',
    ru: 'Ресурс почти исчерпан'
  },
  [K.DataRequestBlocked]: {
    en: 'A data request was blocked',
    uk: 'Запит даних заблоковано',
    ru: 'Запрос данных заблокирован'
  },
  [K.FailedSignIns]: {
    en: 'Many failed sign-ins on one account',
    uk: 'Багато невдалих входів в один обліковий запис',
    ru: 'Много неудачных входов в один аккаунт'
  },
  [K.RolesChanged]: {
    en: 'A role of the admin area was given or taken',
    uk: 'Роль адмін-панелі надано або забрано',
    ru: 'Роль админ-панели выдана или отозвана'
  },
  [K.SubscriptionsRepaired]: {
    en: 'Subscriptions were compared with the payment gateway',
    uk: 'Підписки порівняно з платіжним шлюзом',
    ru: 'Подписки сверены с платёжным шлюзом'
  },
  [K.EmailBouncesRising]: {
    en: 'Email bounces are rising',
    uk: 'Зростає кількість недоставлених листів',
    ru: 'Растёт число недоставленных писем'
  },
  [K.EmailsCountHigh]: {
    en: 'The emails of this month passed the number set',
    uk: 'Листів цього місяця більше за встановлену кількість',
    ru: 'Писем за этот месяц больше установленного числа'
  },
  [K.BackupFailed]: {
    en: 'A backup failed',
    uk: 'Резервне копіювання не вдалося',
    ru: 'Резервное копирование не удалось'
  },
  [K.DomainEnding]: {
    en: 'The domain is near its end',
    uk: 'Термін домену скоро закінчиться',
    ru: 'Срок домена скоро истекает'
  },
  [K.Deployed]: { en: 'A new version is deployed', uk: 'Розгорнуто нову версію', ru: 'Развёрнута новая версия' },
  [K.DeploymentFailed]: { en: 'A deployment failed', uk: 'Розгортання не вдалося', ru: 'Развёртывание не удалось' },
  [K.ServerWantsRestart]: {
    en: 'The server wants a restart',
    uk: 'Сервер потребує перезапуску',
    ru: 'Серверу нужна перезагрузка'
  },
  [K.RunnerDown]: {
    en: 'A runner group has no runner',
    uk: 'У групі виконавців немає жодного виконавця',
    ru: 'В группе исполнителей нет ни одного исполнителя'
  },
  [K.BotUnreadable]: {
    en: 'The settings of a bot cannot be read',
    uk: 'Налаштування бота не вдається прочитати',
    ru: 'Настройки бота не удаётся прочитать'
  },
  [K.ServiceDown]: { en: 'A service is down', uk: 'Сервіс не працює', ru: 'Сервис не работает' },
  [K.ServiceCheckFailed]: {
    en: 'A key or the bot of the service failed its check',
    uk: 'Ключ або бот сервісу не пройшов перевірку',
    ru: 'Ключ или бот сервиса не прошёл проверку'
  },
  [K.ServiceKeyNearCap]: {
    en: 'A key of the service is near its cap',
    uk: 'Ключ сервісу близький до ліміту',
    ru: 'Ключ сервиса близок к лимиту'
  },
  [K.ServiceKeySpent]: {
    en: 'A key of the service has used its cap',
    uk: 'Ключ сервісу вичерпав ліміт',
    ru: 'Ключ сервиса исчерпал лимит'
  },
  [K.AlarmEnded]: {
    en: 'An alarm of the service has ended',
    uk: 'Тривога сервісу минула',
    ru: 'Тревога сервиса миновала'
  }
}

const TITLES_OF_NEW_LANGUAGES: Readonly<
  Record<'fr' | 'de' | 'pl', Readonly<Partial<Record<NotificationKind, string>>>>
> = {
  fr: FRENCH_TITLES,
  de: GERMAN_TITLES,
  pl: POLISH_TITLES
}

/** The title of a kind in a language of the emails; a kind a new language has no title for yet is in English. */
export const titleOf = (kind: NotificationKind, language: EmailLanguage): string =>
  language === 'fr' || language === 'de' || language === 'pl'
    ? (TITLES_OF_NEW_LANGUAGES[language][kind] ?? TITLES[kind].en)
    : TITLES[kind][language]
