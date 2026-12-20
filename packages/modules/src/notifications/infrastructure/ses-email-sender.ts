import { SendEmailCommand, type SendEmailCommandInput, type SendEmailCommandOutput } from '@aws-sdk/client-sesv2'
import type { Email, EmailSender } from '@quaerentor/kernel'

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
    const { MessageId } = await this.client.send(new SendEmailCommand(input))
    return { messageId: MessageId ?? null }
  }
}
