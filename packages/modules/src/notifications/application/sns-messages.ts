import { createVerify, X509Certificate } from 'node:crypto'
import type { Clock } from '@quaerentor/kernel'
import { z } from 'zod'

/** Where the certificates come from: the PEM text at an address that `isSnsCertificateUrl` accepted; a failure to reach it throws. */
export interface SnsCertificates {
  pemAt(url: string): Promise<string>
}

/** The types of message that SNS posts to an HTTPS subscription, and the fields each signs, in the order the signature takes them. */
const SIGNED_FIELDS = {
  Notification: ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
  SubscriptionConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
  UnsubscribeConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
} as const

/** The OpenSSL digests of the two versions of the signature (SignatureVersion 1 is SHA1, 2 is SHA256). */
const DIGESTS: Readonly<Record<string, string>> = { '1': 'RSA-SHA1', '2': 'RSA-SHA256' }

const fieldsSchema = z.object({
  Type: z.enum(['Notification', 'SubscriptionConfirmation', 'UnsubscribeConfirmation']),
  Message: z.string(),
  MessageId: z.string(),
  Timestamp: z.string(),
  TopicArn: z.string(),
  Subject: z.string().optional(),
  SubscribeURL: z.string().optional(),
  Token: z.string().optional(),
  SignatureVersion: z.string(),
  Signature: z.string(),
  SigningCertURL: z.string()
})

/** A message of SNS whose signature, certificate and topic were checked. */
export type SnsMessage = z.infer<typeof fieldsSchema>

/** Why a message was refused: a name for the log, never a part of the message. */
export type SnsRefusal =
  'not-json' | 'shape' | 'topic' | 'certificate-url' | 'certificate' | 'signature' | 'subscribe-url'

export type SnsVerdict = { ok: true; message: SnsMessage } | { ok: false; reason: SnsRefusal }

/** What `EmailEvents` asks of the check of a message, so that it is tested without a signature. */
export interface SnsVerifier {
  verify(raw: unknown): Promise<SnsVerdict>
}

/** SNS's regional hosts, `sns.<region>.amazonaws.com` (`.cn` in China). */
const SNS_HOST = /^sns\.[a-z]{2}(?:-[a-z]+)+-\d\.amazonaws\.com(?:\.cn)?$/

/** The signing certificate's file, as AWS's own validator for Node.js takes it (https://github.com/aws/aws-js-sns-message-validator). */
const CERTIFICATE_PATH = /^\/SimpleNotificationService-[A-Za-z0-9]+\.pem$/

function isSnsAddress(address: string, path: RegExp | null, query: boolean): boolean {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return false
  }
  return (
    url.protocol === 'https:' &&
    url.username === '' &&
    url.password === '' &&
    url.port === '' &&
    SNS_HOST.test(url.hostname) &&
    (path === null || path.test(url.pathname)) &&
    (query || (url.search === '' && url.hash === ''))
  )
}

/** The address of a certificate: https, a host of Amazon SNS alone, no other path than a certificate's file, and no query (a signed call of SNS's API is not one). */
export const isSnsCertificateUrl = (address: string): boolean => isSnsAddress(address, CERTIFICATE_PATH, false)

/** The address that confirms a subscription: https and a host of Amazon SNS alone, so a message cannot make the service call another. */
export const isSnsConfirmationUrl = (address: string): boolean => isSnsAddress(address, null, true)

/**
 * The string that SNS signed: each signed field of the message's type that it has, in the order below, as `Name\nValue\n`; Subject is left out
 * when the message has none. https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message-verify-message-signature.html
 */
function stringToSign(message: SnsMessage): string | null {
  let text = ''
  for (const name of SIGNED_FIELDS[message.Type]) {
    const value = message[name]
    if (value === undefined) {
      if (name === 'Subject') continue
      return null
    }
    text += `${name}\n${value}\n`
  }
  return text
}

/**
 * The check of what SNS posts to the subscription, by AWS's rules (https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message.html):
 * the topic is the service's own, the certificate is Amazon's (its address is SNS's own, the fetch is over https), it is valid now, and the signature
 * over the string of the message's type holds. A message that fails is refused, whatever the password of the address was.
 */
export class SnsMessages implements SnsVerifier {
  constructor(
    private readonly topicArn: string,
    private readonly certificates: SnsCertificates,
    private readonly clock: Clock
  ) {}

  async verify(raw: unknown): Promise<SnsVerdict> {
    const parsed = fieldsSchema.safeParse(raw)
    if (!parsed.success) return { ok: false, reason: 'shape' }
    const message = parsed.data
    // The cheap refusals come before the fetch of a certificate, which a message would otherwise make the service do
    if (this.topicArn === '' || message.TopicArn !== this.topicArn) return { ok: false, reason: 'topic' }
    const algorithm = DIGESTS[message.SignatureVersion]
    const text = stringToSign(message)
    if (algorithm === undefined || text === null) return { ok: false, reason: 'shape' }
    if (!isSnsCertificateUrl(message.SigningCertURL)) return { ok: false, reason: 'certificate-url' }
    const certificate = this.parse(await this.certificates.pemAt(message.SigningCertURL))
    if (certificate === null) return { ok: false, reason: 'certificate' }
    const signature = Buffer.from(message.Signature, 'base64')
    const holds = createVerify(algorithm).update(text, 'utf8').verify(certificate.publicKey, signature)
    return holds ? { ok: true, message } : { ok: false, reason: 'signature' }
  }

  /** The certificate, when it is one and is valid now. */
  private parse(pem: string): X509Certificate | null {
    let certificate: X509Certificate
    try {
      certificate = new X509Certificate(pem)
    } catch {
      return null
    }
    const now = this.clock.now()
    return now >= certificate.validFromDate && now <= certificate.validToDate ? certificate : null
  }
}
