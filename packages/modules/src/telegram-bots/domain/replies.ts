import type { ReplyLanguage } from './updates.js'

// What a user's Telegram bot says to its owner while a channel is connected by it.

export type BotReply = 'choose' | 'connected' | 'shared' | 'problem'

const ENGLISH: Readonly<Record<BotReply, string>> = {
  choose: 'Press the button below and choose your channel, or create a new one there.',
  connected: 'Done: the channel is connected. Go back to the website.',
  shared: 'Another of your bots already posts to this channel. Go back to the website to confirm or choose another.',
  problem: 'The channel could not be connected. Go back to the website: it says why.'
}

/** What a user's Telegram bot says in German (task 26.3). */
const GERMAN: Readonly<Record<BotReply, string>> = {
  choose: 'Drücken Sie den Button unten und wählen Sie Ihren Kanal oder erstellen Sie dort einen neuen.',
  connected: 'Fertig: Der Kanal ist verbunden. Gehen Sie zurück zur Website.',
  shared:
    'In diesen Kanal veröffentlicht schon ein anderer Ihrer Bots. Gehen Sie zurück zur Website, um das zu bestätigen oder einen anderen zu wählen.',
  problem: 'Der Kanal konnte nicht verbunden werden. Gehen Sie zurück zur Website: Dort steht, warum.'
}

/** What the user's Telegram bot says in Polish (task 26.4). */
const POLISH: Readonly<Record<BotReply, string>> = {
  choose: 'Naciśnij przycisk poniżej i wybierz swój kanał albo utwórz tam nowy.',
  connected: 'Gotowe: kanał jest połączony. Wróć na stronę.',
  shared: 'Do tego kanału publikuje już inny Twój bot. Wróć na stronę, aby potwierdzić albo wybrać inny.',
  problem: 'Nie udało się połączyć kanału. Wróć na stronę: tam jest napisane dlaczego.'
}

const REPLIES: Readonly<Record<ReplyLanguage, Readonly<Record<BotReply, string>>>> = {
  en: ENGLISH,
  ru: {
    choose: 'Нажмите кнопку ниже и выберите свой канал или создайте новый.',
    connected: 'Готово: канал подключён. Вернитесь на сайт.',
    shared: 'В этот канал уже пишет другой ваш бот. Вернитесь на сайт, чтобы подтвердить или выбрать другой.',
    problem: 'Не удалось подключить канал. Вернитесь на сайт: там написано почему.'
  },
  uk: {
    choose: 'Натисніть кнопку нижче й виберіть свій канал або створіть новий.',
    connected: 'Готово: канал підключено. Поверніться на сайт.',
    shared: 'У цей канал уже пише інший ваш бот. Поверніться на сайт, щоб підтвердити або вибрати інший.',
    problem: 'Канал не вдалося підключити. Поверніться на сайт: там написано чому.'
  },
  // The two below are English until task 26.3 (de) and 26.4 (pl) each write their line
  fr: {
    choose: 'Appuyez sur le bouton ci-dessous et choisissez votre canal, ou créez-en un nouveau là-bas.',
    connected: 'C’est fait\u202f: le canal est relié. Retournez sur le site.',
    shared:
      'Un autre de vos bots publie déjà dans ce canal. Retournez sur le site pour confirmer ou en choisir un autre.',
    problem: 'Le canal n’a pas pu être relié. Retournez sur le site\u202f: il en donne la raison.'
  },
  // de
  de: GERMAN,
  pl: POLISH
}

const BUTTON: Readonly<Record<ReplyLanguage, string>> = {
  en: 'Choose or create a channel',
  uk: 'Вибрати або створити канал',
  ru: 'Выбрать или создать канал',
  fr: 'Choisir ou créer un canal',
  // English until 26.3 (de) and 26.4 (pl)
  // de
  de: 'Kanal wählen oder erstellen',
  pl: 'Wybierz lub utwórz kanał'
}

export const botReplyText = (reply: BotReply, language: ReplyLanguage): string => REPLIES[language][reply]

/** The rights the bot needs in a channel, and the rights its user needs to give them: Telegram wants the first within the second. */
const NO_RIGHTS = {
  is_anonymous: false,
  can_manage_chat: true,
  can_delete_messages: true,
  can_manage_video_chats: false,
  can_restrict_members: false,
  can_promote_members: false,
  can_change_info: false,
  can_invite_users: false,
  can_post_stories: false,
  can_edit_stories: false,
  can_delete_stories: false,
  can_post_messages: true
}

/** The one button that opens Telegram's list of the user's channels, with a way to make a new one there. */
export const chooseChannelKeyboard = (language: ReplyLanguage, requestId: number): object => ({
  keyboard: [
    [
      {
        text: BUTTON[language],
        request_chat: {
          request_id: requestId,
          chat_is_channel: true,
          user_administrator_rights: { ...NO_RIGHTS, can_promote_members: true },
          bot_administrator_rights: NO_RIGHTS
        }
      }
    ]
  ],
  resize_keyboard: true,
  one_time_keyboard: true
})

export const REMOVE_KEYBOARD = { remove_keyboard: true }
