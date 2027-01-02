import { SendEmailCommand, type SendEmailCommandInput, type SendEmailCommandOutput } from '@aws-sdk/client-sesv2'
import { type Email, type EmailSender, PassingFailure } from '@quaerentor/kernel'
import { networkFailureOf } from '../../http/index.js'

/** What the sender needs of the SES client: it takes a command. */
export interface SesClient {
  send(command: SendEmailCommand): Promise<SendEmailCommandOutput>
}

export interface SesSettings {
  /** The verified sender address of the domain. */
  readonly from: string
  /** The configuration set that publishes bounces, complaints and deliveries; empty for none. */
  readonly configurationSet: string
}

const UTF8 = 'UTF-8'

/** Sends through Amazon SES (task 15.5): the credentials are the role of the machine, never a setting of the service. */
export class SesEmailSender implements EmailSender {
  readonly provider = 'ses'
  readonly delivers = true

  constructor(
    private readonly client: SesClient,
    private readonly settings: SesSettings
  ) {}

  async send({ to, subject, text, html, unsubscribeUrl }: Email): Promise<{ messageId: string | null }> {
    const input: SendEmailCommandInput = {
      FromEmailAddress: this.settings.from,
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: {
          Subject: { Data: subject, Charset: UTF8 },
          Body: { Text: { Data: text, Charset: UTF8 }, Html: { Data: html, Charset: UTF8 } },
          ...(unsubscribeUrl !== undefined && {
            Headers: [
              { Name: 'List-Unsubscribe', Value: `<${unsubscribeUrl}>` },
              { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' }
            ]
          })
        }
      },
      ...(this.settings.configurationSet !== '' && { ConfigurationSetName: this.settings.configurationSet })
    }
    try {
      const { MessageId } = await this.client.send(new SendEmailCommand(input))
      return { messageId: MessageId ?? null }
    } catch (error) {
      throw failureOf(error)
    }
  }
}

/** The names of the failures that pass, which SES may give with a status of its own kind (a limit of requests). */
const PASSING_NAMES = new Set(['TooManyRequestsException', 'ThrottlingException', 'RequestTimeout', 'TimeoutError'])

/** Whether SES's refusal passes: too many requests, or an error of its side. The others (a refused address or message, a key without the right, an unverified domain, a sending paused) last. */
const passes = (name: string | undefined, status: number): boolean =>
  status === 429 || status >= 500 || (name !== undefined && PASSING_NAMES.has(name))

/**
 * What the queue is told of a failure: a `PassingFailure` when SES gave no answer or its refusal passes, a plain `Error` (the job ends at once)
 * when it lasts. SES's own words may name the address (a rejected recipient) and the queue keeps the reason of a failed job, so the reason holds
 * only the name of the failure and its status, or what `networkFailureOf` tells of a failure with no answer. No `cause` goes with it either.
 */
function failureOf(error: unknown): Error {
  const { name, $metadata } = (typeof error === 'object' && error !== null ? error : {}) as {
    name?: unknown
    $metadata?: { httpStatusCode?: number }
  }
  const status = $metadata?.httpStatusCode
  if (status === undefined) return new PassingFailure(`SES gave no answer: ${networkFailureOf(error)}`)
  const named = typeof name === 'string' && /^[A-Za-z]+$/.test(name) ? name : undefined
  const reason = `SES refused an email: ${named ?? 'an error'} ${String(status)}`
  return passes(named, status) ? new PassingFailure(reason) : new Error(reason)
}
