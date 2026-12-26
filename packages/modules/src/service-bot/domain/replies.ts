import type { ReplyLanguage } from './incoming.js'

/** What the service's Telegram bot says, each with the site's address where the person goes on. */
export type Reply = 'joined' | 'moved' | 'taken' | 'ended' | 'stopped' | 'notJoined' | 'other' | 'botMade'

const WRITTEN = {
  en: {
    joined: 'Done: this chat is joined to your Quaerentor Flow account. Send /stop to leave.',
    moved:
      'Done: this chat left the other account and is joined to the account of this link. If you did not ask for it, send /stop.',
    taken:
      'This chat is joined to another account. To move it to the account you are using now, confirm it on the website. If someone else gave you this link, do nothing.',
    ended: 'This link has ended or was used. Get a new one on the website.',
    stopped: 'This chat is left: nothing more will be sent here.',
    notJoined: 'This chat is not joined to any account.',
    other: 'I only send your posts here. Everything else is on the website.',
    botMade:
      'Done: @{bot} is ready, and its token is kept safely. Go back to the website to connect it to your channel.'
  },
  ru: {
    joined: 'Готово: этот чат присоединён к вашему аккаунту Quaerentor Flow. Чтобы выйти, отправьте /stop.',
    moved:
      'Готово: чат отсоединён от другого аккаунта и присоединён к аккаунту из этой ссылки. Если вы этого не просили, отправьте /stop.',
    taken:
      'Этот чат присоединён к другому аккаунту. Чтобы перенести его в тот, в котором вы сейчас, подтвердите это на сайте. Если ссылку вам дал кто-то другой, ничего не делайте.',
    ended: 'Эта ссылка больше не действует. Получите новую на сайте.',
    stopped: 'Чат отсоединён: сюда больше ничего не придёт.',
    notJoined: 'Этот чат не присоединён ни к одному аккаунту.',
    other: 'Сюда я отправляю только ваши посты. Всё остальное — на сайте.',
    botMade: 'Готово: @{bot} создан, а его токен надёжно сохранён. Вернитесь на сайт, чтобы подключить его к каналу.'
  },
  uk: {
    joined: 'Готово: цей чат приєднано до вашого облікового запису Quaerentor Flow. Щоб вийти, надішліть /stop.',
    moved:
      'Готово: чат відʼєднано від іншого облікового запису й приєднано до запису з цього посилання. Якщо ви цього не просили, надішліть /stop.',
    taken:
      'Цей чат приєднано до іншого облікового запису. Щоб перенести його до того, у якому ви зараз, підтвердьте це на сайті. Якщо посилання вам дав хтось інший, нічого не робіть.',
    ended: 'Це посилання вже не діє. Отримайте нове на сайті.',
    stopped: 'Чат відʼєднано: сюди більше нічого не надходитиме.',
    notJoined: 'Цей чат не приєднано до жодного облікового запису.',
    other: 'Сюди я надсилаю лише ваші дописи. Усе інше — на сайті.',
    botMade:
      'Готово: @{bot} створено, а його токен збережено захищено. Поверніться на сайт, щоб підключити його до каналу.'
  }
} as const

/** What the service's Telegram bot says in German (task 26.3). */
const GERMAN_REPLIES: Readonly<Record<Reply, string>> = {
  joined:
    'Fertig: Dieser Chat ist mit Ihrem Konto bei Quaerentor Flow verbunden. Senden Sie /stop, um ihn zu verlassen.',
  moved:
    'Fertig: Dieser Chat hat das andere Konto verlassen und ist mit dem Konto dieses Links verbunden. Wenn Sie das nicht veranlasst haben, senden Sie /stop.',
  taken:
    'Dieser Chat ist mit einem anderen Konto verbunden. Um ihn in das Konto zu verschieben, das Sie gerade verwenden, bestätigen Sie es auf der Website. Wenn Ihnen jemand anderes diesen Link gegeben hat, tun Sie nichts.',
  ended: 'Dieser Link ist abgelaufen oder wurde schon verwendet. Holen Sie sich auf der Website einen neuen.',
  stopped: 'Dieser Chat ist verlassen: Hierher wird nichts mehr gesendet.',
  notJoined: 'Dieser Chat ist mit keinem Konto verbunden.',
  other: 'Ich sende hier nur Ihre Beiträge. Alles andere finden Sie auf der Website.',
  botMade:
    'Fertig: @{bot} ist bereit, und sein Token ist sicher gespeichert. Gehen Sie zurück zur Website, um ihn mit Ihrem Kanal zu verbinden.'
}

/** What the service's Telegram bot says in French (task 26.2). */
const FRENCH: Readonly<Record<Reply, string>> = {
  joined: 'C’est fait\u202f: ce chat est relié à votre compte Quaerentor Flow. Envoyez /stop pour le quitter.',
  moved:
    'C’est fait\u202f: ce chat a quitté l’autre compte et est relié au compte de ce lien. Si vous ne l’avez pas demandé, envoyez /stop.',
  taken:
    'Ce chat est relié à un autre compte. Pour le déplacer vers le compte que vous utilisez maintenant, confirmez-le sur le site. Si quelqu’un d’autre vous a donné ce lien, ne faites rien.',
  ended: 'Ce lien a expiré ou a déjà servi. Obtenez-en un nouveau sur le site.',
  stopped: 'Ce chat est quitté\u202f: plus rien ne sera envoyé ici.',
  notJoined: 'Ce chat n’est relié à aucun compte.',
  other: 'Je n’envoie ici que vos publications. Tout le reste est sur le site.',
  botMade:
    'C’est fait\u202f: @{bot} est prêt, et son jeton est conservé en lieu sûr. Retournez sur le site pour le relier à votre canal.'
}

/** What the service's Telegram bot says in Polish (task 26.4): the second person singular, with no pronoun where the verb says it. */
const POLISH: Readonly<Record<Reply, string>> = {
  joined: 'Gotowe: ten czat jest dołączony do Twojego konta Quaerentor Flow. Aby wyjść, wyślij /stop.',
  moved:
    'Gotowe: ten czat opuścił inne konto i jest dołączony do konta z tego linku. Jeśli to nie Ty o to prosiłeś, wyślij /stop.',
  taken:
    'Ten czat jest dołączony do innego konta. Aby przenieść go na konto, którego teraz używasz, potwierdź to na stronie. Jeśli link dał Ci ktoś inny, nie rób nic.',
  ended: 'Ten link wygasł albo został użyty. Pobierz nowy na stronie.',
  stopped: 'Ten czat został opuszczony: nic więcej tu nie zostanie wysłane.',
  notJoined: 'Ten czat nie jest dołączony do żadnego konta.',
  other: 'Wysyłam tu tylko Twoje posty. Wszystko inne jest na stronie.',
  botMade:
    'Gotowe: @{bot} jest gotowy, a jego token jest bezpiecznie zachowany. Wróć na stronę, aby połączyć go z kanałem.'
}

// Tasks 26.2 (fr), 26.3 (de) and 26.4 (pl) each write their own line below and put it in its own const; until then a language says it in English
const REPLIES: Readonly<Record<ReplyLanguage, Readonly<Record<Reply, string>>>> = {
  ...WRITTEN,
  fr: FRENCH,
  // de
  de: GERMAN_REPLIES,
  pl: POLISH
}

export const replyText = (reply: Reply, language: ReplyLanguage, siteUrl: string, bot = ''): string => {
  const text = REPLIES[language][reply].replace('{bot}', bot)
  return siteUrl === '' ? text : `${text}\n${siteUrl}`
}
