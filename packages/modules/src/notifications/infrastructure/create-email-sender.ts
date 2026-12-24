import { SESv2Client } from '@aws-sdk/client-sesv2'
import { ConfigurationError, type EmailSender } from '@quaerentor/kernel'
import { LoggedEmailSender } from './logged-email-sender.js'
import { SesEmailSender } from './ses-email-sender.js'

export interface EmailSenderSettings {
  /** The sender address, and the region of SES: both, or neither to have the service only log its emails. */
  readonly from: string
  readonly region: string
  readonly configurationSet: string
  /** The site's address, which the links of the emails begin with: an email that is sent has it. */
  readonly siteUrl: string
  /**
   * The key of the IAM user that may send from the address and nothing else (deploy/terraform/identity prints it): both values, or neither. Without
   * it the client takes AWS's own chain (a role of the machine, or the environment of the process), which a server outside AWS does not have.
   */
  readonly accessKeyId?: string | undefined
  readonly secretAccessKey?: string | undefined
}

/** What is set that cannot work: the address and the region need each other, the set and the key need both, and the key's two values need each other. */
function problemsOf({
  from,
  region,
  configurationSet,
  siteUrl,
  accessKeyId = '',
  secretAccessKey = ''
}: EmailSenderSettings): string[] {
  const problems: string[] = []
  if (from !== '' && region === '') problems.push('SES_REGION: needed with EMAIL_FROM')
  if (from === '' && region !== '') problems.push('EMAIL_FROM: needed with SES_REGION')
  const sends = from !== '' && region !== ''
  if (sends && siteUrl === '') problems.push('SITE_URL: needed with EMAIL_FROM')
  if (configurationSet !== '' && !sends) problems.push('SES_CONFIGURATION_SET: needed with EMAIL_FROM and SES_REGION')
  if (accessKeyId !== '' && secretAccessKey === '')
    problems.push('SES_SECRET_ACCESS_KEY: needed with SES_ACCESS_KEY_ID')
  if (accessKeyId === '' && secretAccessKey !== '')
    problems.push('SES_ACCESS_KEY_ID: needed with SES_SECRET_ACCESS_KEY')
  if (accessKeyId !== '' && secretAccessKey !== '' && !sends)
    problems.push('SES_ACCESS_KEY_ID: needed with EMAIL_FROM and SES_REGION')
  return problems
}

/** The service's sender: Amazon SES where it is set, else one that only logs. Part of it set is a mistake. */
export function createEmailSender(settings: EmailSenderSettings): EmailSender {
  const problems = problemsOf(settings)
  if (problems.length > 0) throw new ConfigurationError(problems)
  const { from, region, configurationSet, accessKeyId = '', secretAccessKey = '' } = settings
  if (from === '') return new LoggedEmailSender()
  const credentials = accessKeyId === '' ? undefined : { accessKeyId, secretAccessKey }
  return new SesEmailSender(new SESv2Client({ region, ...(credentials !== undefined && { credentials }) }), {
    from,
    configurationSet
  })
}
