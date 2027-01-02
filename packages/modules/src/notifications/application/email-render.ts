import { EMAIL_TEMPLATE, LEGAL_DOCUMENTS, textInLanguage } from '@quaerentor/contracts'
import {
  GROUP_OF,
  NOTIFICATION_GROUP,
  NOTIFICATION_KIND,
  type NoticeParams,
  type NotificationKind
} from '@quaerentor/kernel'
import { dataRequestDetail } from './data-request-notice.js'
import { type EmailLanguage, emailLanguageOf, titleOf } from './email-titles.js'

export const SERVICE_NAME = 'Quaerentor Flow'

/** The word of a name in a list, or the name itself for one that is not on it. */
const pick = (names: Readonly<Record<string, string>>, key: string): string => names[key] ?? key

/** The words of the emails that are not a notification, and of what every email says around its event, in the languages written so far. */
const WRITTEN = {
  uk: {
    approval: 'Вас впустили в сервіс',
    approvalBody: 'Адмін підтвердив ваш обліковий запис. Тепер можна увійти.',
    open: 'Відкрити сервіс',
    openPost: 'Відкрити допис',
    openBot: 'Відкрити публічну сторінку бота',
    openLanding: 'Відкрити головну сторінку',
    openAdminBot: 'Відкрити бота в бібліотеці ботів адмінки',
    settings: 'Налаштувати сповіщення',
    openReport: 'Відкрити звернення',
    openIncident: 'Відкрити інцидент',
    noReply: 'Відповідь на цей лист до нас не доходить. Пишіть на сторінці звернення.',
    reportStatus: (status: string): string =>
      `Статус: ${pick({ new: 'Нове', in_progress: 'У роботі', resolved: 'Вирішено', wont_fix: 'Виправляти не будемо' }, status)}`,
    incidentSeverity: (severity: string): string =>
      `Серйозність: ${pick({ critical: 'Критична', high: 'Висока', medium: 'Середня', low: 'Низька' }, severity)}`,
    from: (time: string): string => `З ${time}`,
    expectedEnd: (time: string): string => `очікуване завершення ${time}`,
    documents: { terms: 'Умови користування', privacy: 'Політика приватності', cookies: 'Сповіщення про cookie' },
    unsubscribe: 'Більше не надсилати листів цієї групи',
    waits: (hours: string): string => `Допис чекає ${hours} год.; потім діє правило бота для кінця очікування.`,
    waitsNoEnd: 'Допис чекає, доки ви його не опублікуєте чи не відхилите.',
    stillWaits: 'Допис усе ще чекає на вашу перевірку: опублікуйте його чи відхиліть.',
    stillWaitsTitle: 'Допис усе ще чекає на вашу перевірку'
  },
  en: {
    approval: 'You are let in',
    approvalBody: 'An admin has approved your account. You can sign in now.',
    open: 'Open the service',
    openPost: 'Open the post',
    openBot: 'Open the bot’s public page',
    openLanding: 'Open the landing page',
    openAdminBot: 'Open the bot in the admin’s bots library',
    settings: 'Choose the notifications',
    openReport: 'Open the report',
    openIncident: 'Open the incident',
    noReply: 'An answer to this email does not reach us. Write on the page of the report.',
    reportStatus: (status: string): string =>
      `Status: ${pick({ new: 'New', in_progress: 'In progress', resolved: 'Resolved', wont_fix: 'Won’t fix' }, status)}`,
    incidentSeverity: (severity: string): string =>
      `Severity: ${pick({ critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' }, severity)}`,
    from: (time: string): string => `From ${time}`,
    expectedEnd: (time: string): string => `expected end ${time}`,
    documents: { terms: 'Terms of use', privacy: 'Privacy policy', cookies: 'Cookie notice' },
    unsubscribe: 'Stop the emails of this group',
    waits: (hours: string): string =>
      `The post waits for ${hours} hours; then the bot’s rule for the end of the wait applies.`,
    waitsNoEnd: 'The post waits until you publish or discard it.',
    stillWaits: 'The post still waits for your review: publish it or discard it.',
    stillWaitsTitle: 'A post still waits for your review'
  },
  ru: {
    approval: 'Вас впустили в сервис',
    approvalBody: 'Админ подтвердил ваш аккаунт. Теперь можно войти.',
    open: 'Открыть сервис',
    openPost: 'Открыть пост',
    openBot: 'Открыть публичную страницу бота',
    openLanding: 'Открыть главную страницу',
    openAdminBot: 'Открыть бота в библиотеке ботов админки',
    settings: 'Настроить уведомления',
    openReport: 'Открыть обращение',
    openIncident: 'Открыть инцидент',
    noReply: 'Ответ на это письмо до нас не доходит. Пишите на странице обращения.',
    reportStatus: (status: string): string =>
      `Статус: ${pick({ new: 'Новое', in_progress: 'В работе', resolved: 'Решено', wont_fix: 'Исправлять не будем' }, status)}`,
    incidentSeverity: (severity: string): string =>
      `Серьёзность: ${pick({ critical: 'Критическая', high: 'Высокая', medium: 'Средняя', low: 'Низкая' }, severity)}`,
    from: (time: string): string => `С ${time}`,
    expectedEnd: (time: string): string => `ожидаемое завершение ${time}`,
    documents: {
      terms: 'Условия использования',
      privacy: 'Политика конфиденциальности',
      cookies: 'Уведомление о cookie'
    },
    unsubscribe: 'Больше не присылать письма этой группы',
    waits: (hours: string): string => `Пост ждёт ${hours} ч.; затем действует правило бота для конца ожидания.`,
    waitsNoEnd: 'Пост ждёт, пока вы не опубликуете или не отклоните его.',
    stillWaits: 'Пост всё ещё ждёт вашей проверки: опубликуйте его или отклоните.',
    stillWaitsTitle: 'Пост всё ещё ждёт вашей проверки'
  }
}

/** The words of the German emails (task 26.3), the same as the website's German texts. */
const GERMAN_WORDS: (typeof WRITTEN)['en'] = {
  approval: 'Sie wurden eingelassen',
  approvalBody: 'Ein Admin hat Ihr Konto freigegeben. Sie können sich jetzt anmelden.',
  open: 'Den Dienst öffnen',
  openPost: 'Den Beitrag öffnen',
  openBot: 'Die öffentliche Seite des Bots öffnen',
  openLanding: 'Die Startseite öffnen',
  openAdminBot: 'Den Bot in der Bot-Bibliothek des Admin-Bereichs öffnen',
  settings: 'Benachrichtigungen wählen',
  openReport: 'Die Meldung öffnen',
  openIncident: 'Den Vorfall öffnen',
  noReply: 'Eine Antwort auf diese E-Mail erreicht uns nicht. Schreiben Sie auf der Seite der Meldung.',
  reportStatus: (status: string): string =>
    `Status: ${pick({ new: 'Neu', in_progress: 'In Bearbeitung', resolved: 'Gelöst', wont_fix: 'Wird nicht behoben' }, status)}`,
  incidentSeverity: (severity: string): string =>
    `Schweregrad: ${pick({ critical: 'Kritisch', high: 'Hoch', medium: 'Mittel', low: 'Niedrig' }, severity)}`,
  from: (time: string): string => `Ab ${time}`,
  expectedEnd: (time: string): string => `voraussichtliches Ende ${time}`,
  documents: { terms: 'Nutzungsbedingungen', privacy: 'Datenschutzerklärung', cookies: 'Cookie-Hinweis' },
  unsubscribe: 'Die E-Mails dieser Gruppe beenden',
  waits: (hours: string): string =>
    `Der Beitrag wartet ${hours} Stunden; danach gilt die Regel des Bots für das Ende der Wartezeit.`,
  waitsNoEnd: 'Der Beitrag wartet, bis Sie ihn veröffentlichen oder verwerfen.',
  stillWaits: 'Der Beitrag wartet noch auf Ihre Prüfung: Veröffentlichen oder verwerfen Sie ihn.',
  stillWaitsTitle: 'Der Beitrag wartet noch auf Ihre Prüfung'
}

/** The words of the emails in French (task 26.2): «vous», and a narrow no-break space before `;`. */
const FRENCH_WORDS: (typeof WRITTEN)['en'] = {
  approval: 'Vous êtes admis dans le service',
  approvalBody: 'Un administrateur a approuvé votre compte. Vous pouvez vous connecter maintenant.',
  open: 'Ouvrir le service',
  openPost: 'Ouvrir la publication',
  openBot: 'Ouvrir la page publique du bot',
  openLanding: 'Ouvrir la page d’accueil',
  openAdminBot: 'Ouvrir le bot dans la bibliothèque de bots de l’administration',
  settings: 'Choisir les notifications',
  openReport: 'Ouvrir le signalement',
  openIncident: 'Ouvrir l’incident',
  noReply: 'Une réponse à cet e-mail ne nous parvient pas. Écrivez sur la page du signalement.',
  reportStatus: (status: string): string =>
    `Statut\u202f: ${pick({ new: 'Nouveau', in_progress: 'En cours', resolved: 'Résolu', wont_fix: 'Ne sera pas corrigé' }, status)}`,
  incidentSeverity: (severity: string): string =>
    `Gravité\u202f: ${pick({ critical: 'Critique', high: 'Élevée', medium: 'Moyenne', low: 'Faible' }, severity)}`,
  from: (time: string): string => `À partir de ${time}`,
  expectedEnd: (time: string): string => `fin prévue ${time}`,
  documents: {
    terms: 'Conditions d’utilisation',
    privacy: 'Politique de confidentialité',
    cookies: 'Information sur les cookies'
  },
  unsubscribe: 'Arrêter les e-mails de ce groupe',
  waits: (hours: string): string =>
    `La publication attend ${hours} heures\u202f; ensuite la règle du bot pour la fin de l’attente s’applique.`,
  waitsNoEnd: 'La publication attend que vous la publiiez ou l’écartiez.',
  stillWaits: 'La publication attend toujours votre relecture\u202f: publiez-la ou écartez-la.',
  stillWaitsTitle: 'Une publication attend toujours votre relecture'
}

/** The words of the emails in Polish (task 26.4), as the Polish of the website says them. */
const POLISH_WORDS: (typeof WRITTEN)['en'] = {
  approval: 'Wpuszczono Cię do usługi',
  approvalBody: 'Administrator zatwierdził Twoje konto. Możesz się teraz zalogować.',
  open: 'Otwórz usługę',
  openPost: 'Otwórz post',
  openBot: 'Otwórz publiczną stronę bota',
  openLanding: 'Otwórz stronę główną',
  openAdminBot: 'Otwórz bota w bibliotece botów administratora',
  settings: 'Wybierz powiadomienia',
  openReport: 'Otwórz zgłoszenie',
  openIncident: 'Otwórz incydent',
  noReply: 'Odpowiedź na ten e-mail do nas nie dociera. Napisz na stronie zgłoszenia.',
  reportStatus: (status: string): string =>
    `Status: ${pick({ new: 'Nowe', in_progress: 'W toku', resolved: 'Rozwiązane', wont_fix: 'Nie będzie poprawiane' }, status)}`,
  incidentSeverity: (severity: string): string =>
    `Waga: ${pick({ critical: 'Krytyczna', high: 'Wysoka', medium: 'Średnia', low: 'Niska' }, severity)}`,
  from: (time: string): string => `Od ${time}`,
  expectedEnd: (time: string): string => `przewidywany koniec ${time}`,
  documents: { terms: 'Warunki korzystania', privacy: 'Polityka prywatności', cookies: 'Informacja o plikach cookie' },
  unsubscribe: 'Przestań wysyłać e-maile z tej grupy',
  waits: (hours: string): string => `Post czeka ${hours} godz.; potem obowiązuje reguła bota dla końca oczekiwania.`,
  waitsNoEnd: 'Post czeka, aż go opublikujesz lub odrzucisz.',
  stillWaits: 'Post nadal czeka na Twoje sprawdzenie: opublikuj go albo odrzuć.',
  stillWaitsTitle: 'Post nadal czeka na Twoje sprawdzenie'
}

/**
 * The words of every language of the emails. Tasks 26.2 (fr), 26.3 (de) and 26.4 (pl) each write their own and put them in a const of their own;
 * until then a language says them in English.
 */
const WORDS: Readonly<Record<EmailLanguage, (typeof WRITTEN)['en']>> = {
  ...WRITTEN,
  fr: FRENCH_WORDS,
  // de
  de: GERMAN_WORDS,
  pl: POLISH_WORDS
}

/** The text of an admin's or a legal event in a language, in the one order of the service for a language with none (the contracts' `textInLanguage`). */
function textIn(params: NoticeParams, lang: EmailLanguage): string | number | undefined {
  const text: Readonly<Record<string, string | number | undefined>> = params
  return textInLanguage(text, lang)
}

/** What a post that waits says of its wait: how long, that it has no end, or that it still waits. */
function waitsText(words: (typeof WORDS)[EmailLanguage], params: NoticeParams, reminder: boolean): string {
  if (reminder) return words.stillWaits
  const hours = params['waitHours']
  return typeof params['until'] === 'string' && hours !== undefined ? words.waits(String(hours)) : words.waitsNoEnd
}

/** What a maintenance's email says under its title: when it starts, and when it is expected to end when an admin named a time. */
function maintenanceDetail(
  template: RenderInput['template'],
  params: NoticeParams,
  lang: EmailLanguage,
  words: (typeof WORDS)[EmailLanguage]
): string[] {
  if (typeof template !== 'string' || !template.startsWith('service.maintenance_')) return []
  const starts = utcText(params['startsAt'], lang)
  const ends = utcText(params['expectedEnd'], lang)
  return [
    ...(starts === undefined ? [] : [words.from(starts)]),
    ...(ends === undefined ? [] : [words.expectedEnd(ends)])
  ]
}

/** What the email of a new version of a legal page (or of its cancellation) says: the page, when it takes effect, and what changed in the person's language. */
function legalDetail(
  template: RenderInput['template'],
  params: NoticeParams,
  lang: EmailLanguage,
  words: (typeof WORDS)[EmailLanguage]
): string[] {
  if (template !== NOTIFICATION_KIND.TermsChanged && template !== NOTIFICATION_KIND.TermsChangeCancelled) return []
  const document = LEGAL_DOCUMENTS.find((candidate) => candidate === params['document'])
  const starts = template === NOTIFICATION_KIND.TermsChanged ? utcText(params['effectiveAt'], lang) : undefined
  return [
    ...(document === undefined ? [] : [words.documents[document]]),
    ...(starts === undefined ? [] : [words.from(starts)]),
    String(textIn(params, lang) ?? '')
  ]
}

/** What the event names, as the website's list shows it under the title. */
const DETAIL_PARAMS = ['name', 'botName', 'channel', 'source', 'service', 'group', 'resource', 'reason'] as const

export interface RenderedEmail {
  readonly subject: string
  readonly text: string
  readonly html: string
}

export interface RenderInput {
  readonly template: NotificationKind | typeof EMAIL_TEMPLATE.Approval
  readonly params: NoticeParams
  readonly language: string
  readonly siteUrl: string
  /** The page that stops the email's group, when the email has one. */
  readonly unsubscribeUrl?: string
}

/** A moment as the emails write it: in UTC, with the zone named, since an email has no time zone of its person's to ask. */
function utcText(value: string | number | undefined, lang: EmailLanguage): string | undefined {
  const moment = typeof value === 'string' ? new Date(value) : undefined
  if (moment === undefined || Number.isNaN(moment.getTime())) return undefined
  return `${new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(moment)} UTC`
}

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => `&#${String(char.codePointAt(0))};`)

/** The email of an event, in the language of its user (the website's): a subject, a short body and the ways on from it. */
export function renderEmail({ template, params, language, siteUrl, unsubscribeUrl }: RenderInput): RenderedEmail {
  const lang = emailLanguageOf(language)
  const words = WORDS[lang]
  const approval = template === EMAIL_TEMPLATE.Approval
  const reminder = template === NOTIFICATION_KIND.PostAwaitsReview && params['reminder'] === 'true'
  const title = approval ? words.approval : reminder ? words.stillWaitsTitle : titleOf(template, lang)
  // The notice of an admin is its text in the person's language; every other event names what it is about
  const detail = [
    ...(template === NOTIFICATION_KIND.AdminNotice
      ? [textIn(params, lang)]
      : template === NOTIFICATION_KIND.DataRequestBlocked
        ? dataRequestDetail(params, lang)
        : DETAIL_PARAMS.map((name) => params[name])),
    typeof params['percent'] === 'number' ? `${String(params['percent'])}%` : undefined,
    // The status of a report, and the severity of an incident, in the person's language
    typeof params['status'] === 'string' &&
    (template === NOTIFICATION_KIND.ProblemReplied || template === NOTIFICATION_KIND.ReportStatusChanged)
      ? words.reportStatus(params['status'])
      : undefined,
    template === NOTIFICATION_KIND.Incident && typeof params['severity'] === 'string'
      ? words.incidentSeverity(params['severity'])
      : undefined,
    // A maintenance says when it starts and when it is expected to end
    ...maintenanceDetail(template, params, lang, words),
    // A new version of a legal page says which page, from when, and what changed
    ...legalDetail(template, params, lang, words)
  ]
    .filter((value) => value !== undefined && value !== '')
    .join(' · ')
  const area = !approval && GROUP_OF[template] === NOTIFICATION_GROUP.Admin ? 'admin' : approval ? 'sign-in' : 'app'
  const { botId, runId } = params
  const post = template === NOTIFICATION_KIND.PostAwaitsReview && typeof botId === 'string' && typeof runId === 'string'
  // A post that waits is opened at its own page, and the email says how long it waits: it holds none of the post's text
  // A bot recommended in the library is opened at its public page, and one chosen for the landing page at the landing page
  const recommended = template === NOTIFICATION_KIND.BotLibraryPromoted && typeof botId === 'string'
  const onLanding = template === NOTIFICATION_KIND.BotLibraryOnLanding
  // A bot of the places that was changed is opened on the admin's page of the bots library, found by its id
  const placed = template === NOTIFICATION_KIND.PlacedBotChanged && typeof botId === 'string'
  // A report that was answered or moved is opened at its page, and the email says that an answer to it does not reach the conversation; it holds no word of the answer
  const { reportId, incidentId } = params
  const reported =
    (template === NOTIFICATION_KIND.ProblemReplied || template === NOTIFICATION_KIND.ReportStatusChanged) &&
    typeof reportId === 'string'
  // An incident is opened at its page in the admin area
  const incident = template === NOTIFICATION_KIND.Incident && typeof incidentId === 'string'
  const open = reported
    ? `${siteUrl}/${lang}/app/reports/${reportId}`
    : incident
      ? `${siteUrl}/${lang}/admin/support/incidents/${incidentId}`
      : placed
        ? `${siteUrl}/${lang}/admin/bots-library?search=${encodeURIComponent(botId)}`
        : post
          ? `${siteUrl}/${lang}/app/bots/${botId}/runs/${runId}`
          : recommended
            ? `${siteUrl}/${lang}/bots-library/${botId}`
            : onLanding
              ? `${siteUrl}/${lang}`
              : `${siteUrl}/${lang}/${area}`
  const lines = [
    { text: title, strong: true },
    ...(approval ? [{ text: words.approvalBody }] : []),
    ...(post ? [{ text: waitsText(words, params, reminder) }] : []),
    ...(reported ? [{ text: words.noReply }] : []),
    ...(detail === '' ? [] : [{ text: detail }])
  ]
  const links = [
    {
      label: reported
        ? words.openReport
        : incident
          ? words.openIncident
          : placed
            ? words.openAdminBot
            : post
              ? words.openPost
              : recommended
                ? words.openBot
                : onLanding
                  ? words.openLanding
                  : words.open,
      url: open
    },
    ...(approval ? [] : [{ label: words.settings, url: `${siteUrl}/${lang}/app/settings/notifications` }]),
    ...(unsubscribeUrl === undefined ? [] : [{ label: words.unsubscribe, url: unsubscribeUrl }])
  ]
  // French writes a narrow no-break space before a colon
  const colon = lang === 'fr' ? '\u202f:' : ':'
  return {
    subject: `${SERVICE_NAME}${colon} ${title}`,
    text: [...lines.map(({ text }) => text), '', ...links.map(({ label, url }) => `${label}${colon} ${url}`)].join(
      '\n'
    ),
    html: [
      ...lines.map(({ text, strong }) =>
        strong === true ? `<p><strong>${escapeHtml(text)}</strong></p>` : `<p>${escapeHtml(text)}</p>`
      ),
      `<p>${links.map(({ label, url }) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`).join(' · ')}</p>`
    ].join('\n')
  }
}
