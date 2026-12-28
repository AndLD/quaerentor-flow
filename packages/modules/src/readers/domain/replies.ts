import type { ReaderLanguage } from './reader-language.js'

/**
 * What the service's bot says to a reader: as short as can be, in the reader's language, and never a command to stop. The first readers are
 * people who find a phone hard to use, so no reply asks for anything but to write to a person.
 */
export type ReaderReply = 'joined' | 'ended' | 'stopped' | 'removed' | 'contact'

interface Texts {
  readonly joined: string
  readonly ended: string
  readonly stopped: string
  /** `{contact}` is the service's contact */
  readonly removed: string
  readonly contact: string
  /** The same two, for a service with no contact: the one who sent the link */
  readonly removedElsewhere: string
  readonly contactElsewhere: string
  /** The line before the address of the privacy policy */
  readonly policy: string
}

const TEXTS: Readonly<Record<ReaderLanguage, Texts>> = {
  en: {
    joined: 'Done. The posts will come here.',
    ended: 'This link no longer works. Ask the person who sent it.',
    stopped: 'Done. Nothing more will be sent here.',
    removed: 'No posts are sent here now. To ask for them again, write to {contact}',
    contact: 'To change anything, write to {contact}',
    removedElsewhere: 'No posts are sent here now. To ask for them again, write to the person who sent you the link.',
    contactElsewhere: 'To change anything, write to the person who sent you the link.',
    policy: 'Privacy policy:'
  },
  uk: {
    joined: 'Готово. Дописи надходитимуть сюди.',
    ended: 'Це посилання більше не діє. Запитайте в того, хто його надіслав.',
    stopped: 'Готово. Сюди більше нічого не надходитиме.',
    removed: 'Дописи сюди більше не надходять. Щоб їх знову отримувати, напишіть на {contact}',
    contact: 'Щоб щось змінити, напишіть на {contact}',
    removedElsewhere:
      'Дописи сюди більше не надходять. Щоб їх знову отримувати, напишіть тому, хто надіслав вам посилання.',
    contactElsewhere: 'Щоб щось змінити, напишіть тому, хто надіслав вам посилання.',
    policy: 'Політика конфіденційності:'
  },
  ru: {
    joined: 'Готово. Посты будут приходить сюда.',
    ended: 'Эта ссылка больше не действует. Спросите у того, кто её прислал.',
    stopped: 'Готово. Сюда больше ничего не придёт.',
    removed: 'Посты сюда больше не приходят. Чтобы снова их получать, напишите на {contact}',
    contact: 'Чтобы что-то изменить, напишите на {contact}',
    removedElsewhere: 'Посты сюда больше не приходят. Чтобы снова их получать, напишите тому, кто прислал вам ссылку.',
    contactElsewhere: 'Чтобы что-то изменить, напишите тому, кто прислал вам ссылку.',
    policy: 'Политика конфиденциальности:'
  },
  fr: {
    joined: 'C’est fait. Les publications arriveront ici.',
    ended: 'Ce lien ne fonctionne plus. Demandez à la personne qui vous l’a envoyé.',
    stopped: 'C’est fait. Plus rien ne sera envoyé ici.',
    removed: 'Plus aucune publication n’est envoyée ici. Pour les recevoir de nouveau, écrivez à {contact}',
    contact: 'Pour changer quelque chose, écrivez à {contact}',
    removedElsewhere:
      'Plus aucune publication n’est envoyée ici. Pour les recevoir de nouveau, écrivez à la personne qui vous a envoyé le lien.',
    contactElsewhere: 'Pour changer quelque chose, écrivez à la personne qui vous a envoyé le lien.',
    policy: 'Politique de confidentialité\u202f:'
  },
  de: {
    joined: 'Fertig. Die Beiträge kommen hierher.',
    ended: 'Dieser Link funktioniert nicht mehr. Fragen Sie die Person, die ihn geschickt hat.',
    stopped: 'Fertig. Hier wird nichts mehr gesendet.',
    removed: 'Hierher werden keine Beiträge mehr gesendet. Um sie wieder zu erhalten, schreiben Sie an {contact}',
    contact: 'Wenn Sie etwas ändern möchten, schreiben Sie an {contact}',
    removedElsewhere:
      'Hierher werden keine Beiträge mehr gesendet. Um sie wieder zu erhalten, schreiben Sie der Person, die Ihnen den Link geschickt hat.',
    contactElsewhere: 'Wenn Sie etwas ändern möchten, schreiben Sie der Person, die Ihnen den Link geschickt hat.',
    policy: 'Datenschutzerklärung:'
  },
  pl: {
    joined: 'Gotowe. Posty będą przychodzić tutaj.',
    ended: 'Ten link już nie działa. Zapytaj osobę, która go wysłała.',
    stopped: 'Gotowe. Nic więcej nie zostanie tu wysłane.',
    removed: 'Posty nie są tu już wysyłane. Aby znów je dostawać, napisz na {contact}',
    contact: 'Aby cokolwiek zmienić, napisz na {contact}',
    removedElsewhere:
      'Posty nie są tu już wysyłane. Aby znów je dostawać, napisz do osoby, która wysłała Ci link.',
    contactElsewhere: 'Aby cokolwiek zmienić, napisz do osoby, która wysłała Ci link.',
    policy: 'Polityka prywatności:'
  }
}

/** Where a reader's reply leads: the service's contact where one is set, and the address of the privacy policy of the language where there is a site. */
export interface ReplyPlaces {
  readonly contact: string
  readonly siteUrl: string
}

/** The privacy policy of the site, in a language. */
export const policyUrlOf = (siteUrl: string, language: ReaderLanguage): string =>
  siteUrl === '' ? '' : `${siteUrl}/${language}/privacy`

export function readerReplyText(reply: ReaderReply, language: ReaderLanguage, places: ReplyPlaces): string {
  const texts = TEXTS[language]
  const named = places.contact !== ''
  switch (reply) {
    case 'joined': {
      const policy = policyUrlOf(places.siteUrl, language)
      return policy === '' ? texts.joined : `${texts.joined}\n${texts.policy} ${policy}`
    }
    case 'ended':
      return texts.ended
    case 'stopped':
      return texts.stopped
    case 'removed':
      return named ? texts.removed.replace('{contact}', places.contact) : texts.removedElsewhere
    case 'contact':
      return named ? texts.contact.replace('{contact}', places.contact) : texts.contactElsewhere
  }
}

/** The description that Telegram shows in the empty chat before Start, in a language (task 27.1): what the bot sends, and the policy. */
const DESCRIPTIONS: Readonly<Record<ReaderLanguage, string>> = {
  en: 'This bot sends you the posts of news bots of Quaerentor Flow here, in Telegram. Press the button below to get them.',
  uk: 'Цей бот надсилає вам сюди, в Telegram, дописи новинних ботів Quaerentor Flow. Натисніть кнопку внизу, щоб їх отримувати.',
  ru: 'Этот бот присылает вам сюда, в Telegram, посты новостных ботов Quaerentor Flow. Нажмите кнопку внизу, чтобы их получать.',
  fr: 'Ce bot vous envoie ici, dans Telegram, les publications des bots d’actualités de Quaerentor Flow. Appuyez sur le bouton en bas pour les recevoir.',
  de: 'Dieser Bot sendet Ihnen hier in Telegram die Beiträge der Nachrichten-Bots von Quaerentor Flow. Drücken Sie unten auf den Knopf, um sie zu erhalten.',
  pl: 'Ten bot wysyła Ci tutaj, w Telegramie, posty botów informacyjnych Quaerentor Flow. Naciśnij przycisk na dole, aby je dostawać.'
}

/** The longest description Telegram keeps. */
export const LONGEST_DESCRIPTION = 512

export function descriptionText(language: ReaderLanguage, siteUrl: string): string {
  const policy = policyUrlOf(siteUrl, language)
  return policy === '' ? DESCRIPTIONS[language] : `${DESCRIPTIONS[language]}\n${TEXTS[language].policy} ${policy}`
}
