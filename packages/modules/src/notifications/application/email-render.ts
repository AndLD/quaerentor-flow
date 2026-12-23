import { EMAIL_TEMPLATE } from '@quaerentor/contracts'
import {
  GROUP_OF,
  NOTIFICATION_GROUP,
  NOTIFICATION_KIND,
  type NoticeParams,
  type NotificationKind
} from '@quaerentor/kernel'
import { type EmailLanguage, TITLES } from './email-titles.js'

export const SERVICE_NAME = 'Quaerentor Flow'

/** The words of the emails that are not a notification, and of what every email says around its event. */
const WORDS = {
  uk: {
    approval: 'Вас впустили в сервіс',
    approvalBody: 'Адмін підтвердив ваш обліковий запис. Тепер можна увійти.',
    open: 'Відкрити сервіс',
    openPost: 'Відкрити допис',
    settings: 'Налаштувати сповіщення',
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
    settings: 'Choose the notifications',
    unsubscribe: 'Stop the emails of this group',
    waits: (hours: string): string =>
      `The post waits for ${hours} hours; then the bot’s rule for the end of the wait applies.`,
    waitsNoEnd: 'The post waits until you publish or discard it.',
    stillWaits: 'The post still waits for your review: publish it or discard it.',
    stillWaitsTitle: 'A post still waits for your review'
  }
} as const

/** What a post that waits says of its wait: how long, that it has no end, or that it still waits. */
function waitsText(words: (typeof WORDS)[EmailLanguage], params: NoticeParams, reminder: boolean): string {
  if (reminder) return words.stillWaits
  const hours = params['waitHours']
  return typeof params['until'] === 'string' && hours !== undefined ? words.waits(String(hours)) : words.waitsNoEnd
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

const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) => `&#${String(char.codePointAt(0))};`)

/** The email of an event, in the language of its user (the website's, uk or en): a subject, a short body and the ways on from it. */
export function renderEmail({ template, params, language, siteUrl, unsubscribeUrl }: RenderInput): RenderedEmail {
  const lang: EmailLanguage = language === 'uk' ? 'uk' : 'en'
  const words = WORDS[lang]
  const approval = template === EMAIL_TEMPLATE.Approval
  const reminder = template === NOTIFICATION_KIND.PostAwaitsReview && params['reminder'] === 'true'
  const title = approval ? words.approval : reminder ? words.stillWaitsTitle : TITLES[template][lang]
  // The notice of an admin is its text in the person's language; every other event names what it is about
  const detail = [
    ...(template === NOTIFICATION_KIND.AdminNotice ? [params[lang]] : DETAIL_PARAMS.map((name) => params[name])),
    typeof params['percent'] === 'number' ? `${String(params['percent'])}%` : undefined
  ]
    .filter((value) => value !== undefined && value !== '')
    .join(' · ')
  const area = !approval && GROUP_OF[template] === NOTIFICATION_GROUP.Admin ? 'admin' : approval ? 'sign-in' : 'app'
  const { botId, runId } = params
  const post = template === NOTIFICATION_KIND.PostAwaitsReview && typeof botId === 'string' && typeof runId === 'string'
  // A post that waits is opened at its own page, and the email says how long it waits: it holds none of the post's text
  const open = post ? `${siteUrl}/${lang}/app/bots/${botId}/runs/${runId}` : `${siteUrl}/${lang}/${area}`
  const lines = [
    { text: title, strong: true },
    ...(approval ? [{ text: words.approvalBody }] : []),
    ...(post ? [{ text: waitsText(words, params, reminder) }] : []),
    ...(detail === '' ? [] : [{ text: detail }])
  ]
  const links = [
    { label: post ? words.openPost : words.open, url: open },
    ...(approval ? [] : [{ label: words.settings, url: `${siteUrl}/${lang}/app/settings/notifications` }]),
    ...(unsubscribeUrl === undefined ? [] : [{ label: words.unsubscribe, url: unsubscribeUrl }])
  ]
  return {
    subject: `${SERVICE_NAME}: ${title}`,
    text: [...lines.map(({ text }) => text), '', ...links.map(({ label, url }) => `${label}: ${url}`)].join('\n'),
    html: [
      ...lines.map(({ text, strong }) =>
        strong === true ? `<p><strong>${escapeHtml(text)}</strong></p>` : `<p>${escapeHtml(text)}</p>`
      ),
      `<p>${links.map(({ label, url }) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`).join(' · ')}</p>`
    ].join('\n')
  }
}
