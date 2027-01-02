import { randomUUID } from 'node:crypto'
import {
  API_PREFIX,
  AVATAR_CONTENT_TYPE,
  type CreateReport,
  type CreateReportMessage,
  looksLikeSecret,
  REPORT_AUTHOR,
  REPORT_PICTURE_FOLDER,
  REPORT_RULES,
  type Report,
  type ReportAllowance,
  type ReportList
} from '@quaerentor/contracts'
import { failed, type Clock, NOTIFICATION_KIND, type Notifier, type Result, succeeded } from '@quaerentor/kernel'
import { avatarBytesOf, FileStorageUnavailable, type FileStorage } from '../../accounts/index.js'
import { rollingWindowStart } from '../../plans/index.js'
import { reopenableSince, reopenableUntil } from '../domain/report-reopening.js'
import {
  type NewReportMessage,
  REPORT_WRITE,
  type ReportStore,
  type StoredReport,
  type StoredReportPicture
} from './report-store.js'

/** The token of `Reports` among the providers. */
export const REPORTS = Symbol('Reports')

/** Why a report or a message is not taken; the text is never said. */
export const REPORT_FAILURE = {
  /** The text looks like a key or a token. */
  Secret: 'secret',
  /** The user's new reports of the day are used up. */
  ReportsUsed: 'reports_used',
  /** The user's messages of the day are used up. */
  MessagesUsed: 'messages_used',
  /** The report was closed more than its days ago. */
  Closed: 'closed',
  /** The report is not the user's, or there is none. */
  NotFound: 'not_found'
} as const
export type ReportFailure = (typeof REPORT_FAILURE)[keyof typeof REPORT_FAILURE]

/** Where a failure that changes nothing for the person is written down; it never holds a text of a report. */
export interface ReportWarnings {
  warn(message: string): void
}

/** The characters of the first message that the list shows. */
const TITLE_LENGTH = 80

export const titleOf = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1)}…` : line
}

/** The address a picture is served at: by its key, so that no address of the storage is ever kept or told (the route `getReportPicture`). */
export const pictureUrlOf = (key: string): string => `/${API_PREFIX}/files/${key}`

/** The key of a new picture in the file storage, beside the avatars' folder. */
const keyOf = (id: string): string => `${REPORT_PICTURE_FOLDER}/${id}.jpg`

/**
 * The reports of a user to the support (task 18.2, record 0010): a conversation with the admins, begun by a form and followed on a page. The user reads and writes
 * only their own; the text and the pictures are outside text and personal data, so nothing of them is logged. A picture is checked as an avatar is (the same
 * code) and kept under a new key of its own, and the files of a report that fails to be written are deleted again. The admins' answers and the status they set
 * are read here as they are stored; writing them is the admins' board's (task 18.4).
 */
export class Reports {
  constructor(
    private readonly store: ReportStore,
    private readonly files: FileStorage,
    private readonly clock: Clock,
    private readonly warnings: ReportWarnings,
    /** The admins of support are told of a new report (task 18.5). */
    private readonly notifier: Pick<Notifier, 'tellAdmins'>,
    private readonly newId: () => string = randomUUID
  ) {}

  /** How many new reports the user has left, and whether pictures can be kept. */
  async allowance(userId: string): Promise<ReportAllowance> {
    const used = await this.store.countSince(userId, rollingWindowStart(this.clock.now()))
    return {
      left: Math.max(0, REPORT_RULES.reportsPerDay - used),
      limit: REPORT_RULES.reportsPerDay,
      pictures: this.files.keeps
    }
  }

  /**
   * Begins a report. Throws an `ImageRefused` for a picture that is no JPEG of an avatar's size, and a `FileStorageUnavailable` for a picture where no storage
   * is set.
   */
  async create(userId: string, input: CreateReport): Promise<Result<Report, ReportFailure>> {
    // The page and the browser are the form's, but the route takes any: a key is never in them either
    if ([input.text, input.context.page, input.context.browser].some(looksLikeSecret))
      return failed(REPORT_FAILURE.Secret)
    const at = this.clock.now()
    // Before a file is kept: a refused picture leaves nothing behind
    const bytes = this.bytesOf(input.pictures)
    const context = await this.store.contextOf(userId, input.context.botId, input.context.runId)
    const id = this.newId()
    const pictures = await this.keep(bytes)
    try {
      const written = await this.store.create(
        {
          id,
          userId,
          kind: input.kind,
          context: { ...input.context, ...context },
          message: { id: this.newId(), text: input.text, pictures }
        },
        at,
        { perDay: REPORT_RULES.reportsPerDay, since: rollingWindowStart(at) }
      )
      if (written !== REPORT_WRITE.Done) {
        await this.discard(pictures)
        return failed(REPORT_FAILURE.ReportsUsed)
      }
    } catch (error) {
      await this.discard(pictures)
      throw error
    }
    // What the admins hear is the report's kind and its id: no name, no email and no word of the text. The notifier fails nothing
    await this.notifier.tellAdmins({
      kind: NOTIFICATION_KIND.ReportCreated,
      params: { reportId: id, kind: input.kind },
      key: `${NOTIFICATION_KIND.ReportCreated}:${id}`
    })
    return this.read(userId, id).then((report) => succeeded(this.present(report)))
  }

  /** The user's reports, the last changed first. */
  async list(userId: string): Promise<ReportList> {
    return {
      reports: (await this.store.list(userId)).map(({ firstText, lastAuthor, createdAt, updatedAt, ...report }) => ({
        ...report,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        title: titleOf(firstText),
        answered: lastAuthor === REPORT_AUTHOR.Admin
      }))
    }
  }

  /** One of the user's reports with its conversation, or nothing when it is not theirs. */
  async report(userId: string, reportId: string): Promise<Report | null> {
    const found = await this.store.find(userId, reportId)
    return found === null ? null : this.present(found)
  }

  /**
   * One more message of the user to their report; a closed report is opened again by it within its days. Throws an `ImageRefused` or a
   * `FileStorageUnavailable` as `create` does.
   */
  async reply(userId: string, reportId: string, input: CreateReportMessage): Promise<Result<Report, ReportFailure>> {
    if (looksLikeSecret(input.text)) return failed(REPORT_FAILURE.Secret)
    // A report that is not the user's is told so before a file is kept
    if ((await this.store.find(userId, reportId)) === null) return failed(REPORT_FAILURE.NotFound)
    const at = this.clock.now()
    const pictures = await this.keep(this.bytesOf(input.pictures))
    let written: (typeof REPORT_WRITE)[keyof typeof REPORT_WRITE]
    try {
      written = await this.store.addMessage(
        userId,
        reportId,
        { id: this.newId(), text: input.text, pictures } satisfies NewReportMessage,
        at,
        {
          perDay: REPORT_RULES.messagesPerDay,
          since: rollingWindowStart(at),
          reopenSince: reopenableSince(at, REPORT_RULES.reopenDays)
        }
      )
    } catch (error) {
      await this.discard(pictures)
      throw error
    }
    if (written !== REPORT_WRITE.Done) {
      await this.discard(pictures)
      return failed(
        written === REPORT_WRITE.Used
          ? REPORT_FAILURE.MessagesUsed
          : written === REPORT_WRITE.Closed
            ? REPORT_FAILURE.Closed
            : REPORT_FAILURE.NotFound
      )
    }
    return this.read(userId, reportId).then((report) => succeeded(this.present(report)))
  }

  /** The key of a picture that a name of the path stands for, when the person may read it: the user of its report. */
  async pictureOf(userId: string, key: string): Promise<Uint8Array | null> {
    if ((await this.store.pictureOwnerOf(key)) !== userId) return null
    return this.files.get(key)
  }

  /** The bytes of a picture for an admin who holds the permission to see the reports, which the route checked. */
  async pictureForAdmin(key: string): Promise<Uint8Array | null> {
    return (await this.store.pictureOwnerOf(key)) === null ? null : this.files.get(key)
  }

  private async read(userId: string, reportId: string): Promise<StoredReport> {
    const found = await this.store.find(userId, reportId)
    // Written a moment ago, by this user
    if (found === null) throw new Error('A report that was written is not there')
    return found
  }

  private bytesOf(images: readonly string[]): Buffer[] {
    const bytes = images.map((image) => avatarBytesOf(image))
    if (bytes.length > 0 && !this.files.keeps) throw new FileStorageUnavailable('no file storage is set')
    return bytes
  }

  /** Keeps the files under new keys; the ones already kept are deleted again when a later one fails. */
  private async keep(bytes: readonly Buffer[]): Promise<StoredReportPicture[]> {
    const kept: StoredReportPicture[] = []
    try {
      for (const [position, picture] of bytes.entries()) {
        const id = this.newId()
        const key = keyOf(id)
        await this.files.put(key, picture, AVATAR_CONTENT_TYPE)
        kept.push({ id, key, position })
      }
    } catch (error) {
      await this.discard(kept)
      throw error
    }
    return kept
  }

  /** A file that stays costs a few kilobytes; a failure to delete it must not hide why the report was refused. */
  private async discard(pictures: readonly StoredReportPicture[]): Promise<void> {
    await Promise.all(
      pictures.map((picture) =>
        this.files.delete(picture.key).catch((error: unknown) => {
          this.warnings.warn(`A picture of a report that was not written was not deleted: ${String(error)}`)
        })
      )
    )
  }

  private present(report: StoredReport): Report {
    const first = report.messages[0]
    const last = report.messages.at(-1)
    return {
      id: report.id,
      kind: report.kind,
      status: report.status,
      createdAt: report.createdAt.toISOString(),
      updatedAt: report.updatedAt.toISOString(),
      title: titleOf(first?.text ?? ''),
      answered: last?.author === REPORT_AUTHOR.Admin,
      page: report.page,
      browser: report.browser,
      botId: report.botId,
      runId: report.runId,
      closedAt: report.closedAt?.toISOString() ?? null,
      reopenableUntil:
        reopenableUntil(report.closedAt, this.clock.now(), REPORT_RULES.reopenDays)?.toISOString() ?? null,
      messages: report.messages.map((message) => ({
        id: message.id,
        author: message.author,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
        pictures: [...message.pictures]
          .sort((a, b) => a.position - b.position)
          .map(({ key }) => ({ url: pictureUrlOf(key) }))
      }))
    }
  }
}
