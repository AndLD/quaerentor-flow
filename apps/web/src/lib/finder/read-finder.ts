import { BOT_STANDING, CONTENT_KEY, type ContentKey, SESSION_COOKIE } from '@quaerentor/contracts'
import { cookies } from 'next/headers'
import { hasLocale } from 'next-intl'
import { messages } from '@/i18n/messages'
import { routing } from '@/i18n/routing'
import { readOwnAccess } from '@/lib/admin/read-access'
import { readBots } from '@/lib/bots/read-bots'
import { historyOpenToUsers } from '@/lib/bots/history-access'
import { readSharing } from '@/lib/bots/read-standing'
import { readLimits } from '@/lib/limits/read-limits'
import { holdsAdminRights } from '@/lib/session/guards'
import { readContentAccessOf } from '@/lib/site/content'
import { adminAnswer, cabinetAnswer } from './cut'

// The two routes of the header's search answer through these (I-246). Each is for its area and reads what the signed-in visitor may open there; a
// visitor who may open nothing gets a status and no list. The answer is never kept: a change of a role or of a switch is seen at once.

const HEADERS = { 'Cache-Control': 'no-store' } as const

const refuse = (status: number): Response => Response.json({}, { status, headers: HEADERS })

/** The language of the request's address, or nothing for an address that names none. */
const messagesOf = (locale: string): (typeof messages)[keyof typeof messages] | null =>
  hasLocale(routing.locales, locale) ? messages[locale] : null

/** The answer of the cabinet's search: its pages, the places of the visitor's bots that their role opens, and their bots by name. */
export async function answerCabinet(locale: string): Promise<Response> {
  const texts = messagesOf(locale)
  if (texts === null) return refuse(404)
  if (!(await cookies()).get(SESSION_COOKIE)?.value) return refuse(401)
  const [own, sharing, usage, library] = await Promise.all([
    readBots(),
    readSharing(),
    readLimits(),
    readContentAccessOf(CONTENT_KEY.BotsLibrary)
  ])
  const opened = new Set<ContentKey>(library === null ? [] : [CONTENT_KEY.BotsLibrary])
  const bots = [
    ...own.map(({ id, name }) => ({ id, name, access: BOT_STANDING.Owner })),
    ...sharing.shared.map(({ id, name, access }) => ({ id, name, access }))
  ]
  return Response.json(
    cabinetAnswer({ bots, limits: usage.limits, opened, historyOpen: historyOpenToUsers() }, texts),
    {
      headers: HEADERS
    }
  )
}

/** The answer of the admin area's search: the entries of the permissions of an admin who signed in with the second factor, and none for anyone else. */
export async function answerAdmin(locale: string): Promise<Response> {
  const texts = messagesOf(locale)
  if (texts === null) return refuse(404)
  if (!(await cookies()).get(SESSION_COOKIE)?.value) return refuse(401)
  const access = await readOwnAccess()
  if (!holdsAdminRights(access) || !access.secondFactor) return refuse(403)
  return Response.json(adminAnswer(access.permissions, texts), { headers: HEADERS })
}
