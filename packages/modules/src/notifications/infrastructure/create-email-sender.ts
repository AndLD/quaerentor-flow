import { SESv2Client } from '@aws-sdk/client-sesv2'
import type { EmailSender } from '@quaerentor/kernel'
import { LoggedEmailSender } from './logged-email-sender.js'
import { SesEmailSender } from './ses-email-sender.js'

export interface EmailSenderSettings {
  /** The sender address, and the region of SES: without both the service only logs its emails (until 16.7). */
  readonly from: string
  readonly region: string
  readonly configurationSet: string
}

/** The service's sender: Amazon SES where it is set, else one that only logs. */
export function createEmailSender({ from, region, configurationSet }: EmailSenderSettings): EmailSender {
  if (from === '' || region === '') return new LoggedEmailSender()
  return new SesEmailSender(new SESv2Client({ region }), { from, configurationSet })
}
