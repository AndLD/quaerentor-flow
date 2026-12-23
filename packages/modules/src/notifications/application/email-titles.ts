import { NOTIFICATION_KIND as K, type NotificationKind } from '@quaerentor/kernel'

/** The languages of the emails, as of the website. */
export type EmailLanguage = 'uk' | 'en'

/** What each kind says in an email's subject and first line, in both languages (the same words as the website's list). */
export const TITLES: Readonly<Record<NotificationKind, Readonly<Record<EmailLanguage, string>>>> = {
  [K.PostPublished]: { en: 'A post is published', uk: 'Допис опубліковано' },
  [K.RunFailed]: { en: 'A run failed', uk: 'Запуск не вдався' },
  [K.PostRejected]: { en: 'A post was left out by the language check', uk: 'Допис не пройшов перевірку мови' },
  [K.PostNotDelivered]: { en: 'A post reached no destination', uk: 'Допис не дійшов нікуди' },
  [K.PostPartlyDelivered]: { en: 'A post reached a channel only in part', uk: 'Пост дійшов до каналу лише частково' },
  [K.PostResent]: { en: 'The result of sending a post again', uk: 'Результат повторного надсилання допису' },
  [K.PostTakenDown]: { en: 'The result of taking a post down', uk: 'Результат вилучення допису з каналів' },
  [K.RunCleared]: { en: 'The result of clearing a run', uk: 'Результат очищення запуску' },
  [K.PostAwaitsReview]: { en: 'A post waits for your review', uk: 'Допис чекає на вашу перевірку' },
  [K.BotPaused]: { en: 'A bot is paused after repeated failures', uk: 'Бота призупинено після кількох невдач поспіль' },
  [K.BotPausedNoChat]: {
    en: 'A bot is paused: its private chat was left',
    uk: 'Бота призупинено: приватний чат залишено'
  },
  [K.RunsUsedUp]: { en: 'The runs of the last 24 hours are used up', uk: 'Запуски за останні 24 години вичерпано' },
  [K.TestPossible]: { en: 'You can test your bot now', uk: 'Тепер можна протестувати бота' },
  [K.BotTokenLost]: {
    en: 'A bot’s token or its rights in a channel are lost',
    uk: 'Втрачено токен бота або його права в каналі'
  },
  [K.DigestsWaiting]: {
    en: 'Your digests wait: Telegram does not take the service’s bot now. A channel with a bot of your own still works',
    uk: 'Ваші дайджести чекають: Telegram зараз не приймає бота сервісу. Канал із власним ботом працює як завжди'
  },
  [K.ApiKeyFailing]: { en: 'Your API key is failing', uk: 'Ваш API-ключ не працює' },
  [K.SourceStopped]: { en: 'A source stopped working', uk: 'Джерело перестало працювати' },
  [K.SourceApproved]: { en: 'Your source is approved for the library', uk: 'Ваше джерело додано до бібліотеки' },
  [K.SourceRejected]: { en: 'Your source is rejected for the library', uk: 'Ваше джерело не прийнято до бібліотеки' },
  [K.LimitsChanged]: { en: 'An admin changed your limits', uk: 'Адміністратор змінив ваші ліміти' },
  [K.AccountBlocked]: { en: 'Your account is blocked', uk: 'Ваш обліковий запис заблоковано' },
  [K.AccountUnblocked]: { en: 'Your account is unblocked', uk: 'Ваш обліковий запис розблоковано' },
  [K.DeletionScheduled]: {
    en: 'The deletion of your account is scheduled',
    uk: 'Заплановано видалення вашого облікового запису'
  },
  [K.DeletionReminder]: { en: 'Your account will be erased soon', uk: 'Ваш обліковий запис скоро буде стерто' },
  [K.DeletionCancelled]: {
    en: 'The deletion of your account is cancelled',
    uk: 'Видалення вашого облікового запису скасовано'
  },
  [K.DataExportReady]: { en: 'Your data export is ready', uk: 'Експорт ваших даних готовий' },
  [K.TermsChanged]: {
    en: 'The terms, the privacy policy or the cookie notice changed',
    uk: 'Змінилися умови користування, політика приватності або сповіщення про cookie'
  },
  [K.TermsChangeCancelled]: {
    en: 'A change of the terms, the privacy policy or the cookie notice is cancelled',
    uk: 'Зміну умов користування, політики приватності або сповіщення про cookie скасовано'
  },
  [K.ProblemReplied]: { en: 'There is a reply to your problem', uk: 'Є відповідь на ваше повідомлення про проблему' },
  [K.SetupReminder]: {
    en: 'A reminder in Telegram to finish your setup',
    uk: 'Нагадування в Telegram завершити налаштування'
  },
  [K.NewDeviceSignIn]: { en: 'A sign-in from a new device', uk: 'Вхід із нового пристрою' },
  [K.PasswordChanged]: { en: 'Your password is changed', uk: 'Ваш пароль змінено' },
  [K.EmailChanged]: { en: 'Your email is changed', uk: 'Вашу електронну пошту змінено' },
  [K.MfaEnabled]: { en: 'Multi-factor sign-in is on', uk: 'Багатофакторний вхід увімкнено' },
  [K.MfaDisabled]: { en: 'Multi-factor sign-in is off', uk: 'Багатофакторний вхід вимкнено' },
  [K.GoogleLinked]: { en: 'Google is linked', uk: 'Google під’єднано' },
  [K.GoogleUnlinked]: { en: 'Google is unlinked', uk: 'Google від’єднано' },
  [K.SignedOutEverywhere]: { en: 'You are signed out everywhere', uk: 'Ви вийшли на всіх пристроях' },
  [K.BotInvitation]: { en: 'An invitation to a shared bot', uk: 'Запрошення до спільного бота' },
  [K.BotInvitationAnswered]: { en: 'Your invitation is answered', uk: 'На ваше запрошення відповіли' },
  [K.BotAccessChanged]: { en: 'Your access to a shared bot changed', uk: 'Ваш доступ до спільного бота змінився' },
  [K.MaintenanceAnnounced]: { en: 'Maintenance is announced', uk: 'Оголошено технічні роботи' },
  [K.MaintenanceStarted]: { en: 'Maintenance started', uk: 'Технічні роботи почалися' },
  [K.MaintenanceEnded]: { en: 'Maintenance ended', uk: 'Технічні роботи завершено' },
  [K.MaintenanceCancelled]: { en: 'Maintenance is cancelled', uk: 'Технічні роботи скасовано' },
  [K.AdminNotice]: { en: 'A notice from the service', uk: 'Повідомлення від сервісу' },
  [K.UserJoined]: { en: 'A new user joined', uk: 'Приєднався новий користувач' },
  [K.WaitlistJoined]: { en: 'A person joined the waiting list', uk: 'Нова людина в списку очікування' },
  [K.UserCapReached]: { en: 'The cap of users is reached', uk: 'Досягнуто межі кількості користувачів' },
  [K.RunsFailingInARow]: {
    en: 'Scheduled runs of a bot fail in a row',
    uk: 'Запуски бота за розкладом не вдаються поспіль'
  },
  [K.SourceFailing]: { en: 'A source is failing', uk: 'Джерело не працює' },
  [K.JobsPilingUp]: { en: 'Failed jobs are piling up', uk: 'Накопичуються невдалі завдання' },
  [K.Incident]: { en: 'An incident', uk: 'Інцидент' },
  [K.FreeTierNearLimit]: { en: 'A free tier is near its limit', uk: 'Безкоштовний тариф майже вичерпано' },
  [K.ResourceNearLimit]: { en: 'A resource is near its limit', uk: 'Ресурс майже вичерпано' },
  [K.DataRequestBlocked]: { en: 'A data request was blocked', uk: 'Запит даних заблоковано' },
  [K.FailedSignIns]: { en: 'Many failed sign-ins on one account', uk: 'Багато невдалих входів в один обліковий запис' },
  [K.RolesChanged]: { en: 'A role of the admin area was given or taken', uk: 'Роль адмін-панелі надано або забрано' },
  [K.EmailBouncesRising]: { en: 'Email bounces are rising', uk: 'Зростає кількість недоставлених листів' },
  [K.BackupFailed]: { en: 'A backup failed', uk: 'Резервне копіювання не вдалося' },
  [K.DomainEnding]: { en: 'The domain is near its end', uk: 'Термін домену скоро закінчиться' },
  [K.Deployed]: { en: 'A new version is deployed', uk: 'Розгорнуто нову версію' },
  [K.DeploymentFailed]: { en: 'A deployment failed', uk: 'Розгортання не вдалося' },
  [K.ServerWantsRestart]: { en: 'The server wants a restart', uk: 'Сервер потребує перезапуску' },
  [K.RunnerDown]: { en: 'A runner group has no runner', uk: 'У групі виконавців немає жодного виконавця' },
  [K.ServiceDown]: { en: 'A service is down', uk: 'Сервіс не працює' },
  [K.ServiceCheckFailed]: {
    en: 'A key or the bot of the service failed its check',
    uk: 'Ключ або бот сервісу не пройшов перевірку'
  },
  [K.ServiceKeyNearCap]: { en: 'A key of the service is near its cap', uk: 'Ключ сервісу близький до ліміту' },
  [K.ServiceKeySpent]: { en: 'A key of the service has used its cap', uk: 'Ключ сервісу вичерпав ліміт' },
  [K.AlarmEnded]: { en: 'An alarm of the service has ended', uk: 'Тривога сервісу минула' }
}
