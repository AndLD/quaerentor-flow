import { createSign, generateKeyPairSync, type KeyObject } from 'node:crypto'

// An SNS that a test owns: a key pair with a certificate built by hand (Node cannot make one), and messages signed the way AWS signs them
// (https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message-verify-message-signature.html)

const der = (tag: number, body: Buffer): Buffer => {
  const length =
    body.length < 128
      ? Buffer.from([body.length])
      : body.length < 256
        ? Buffer.from([0x81, body.length])
        : Buffer.from([0x82, body.length >> 8, body.length & 0xff])
  return Buffer.concat([Buffer.from([tag]), length, body])
}
const sequence = (...parts: Buffer[]): Buffer => der(0x30, Buffer.concat(parts))
const utcTime = (date: Date): Buffer =>
  der(0x17, Buffer.from(`${date.toISOString().slice(2, 19).replace(/[-:T]/g, '')}Z`))
const SHA256_WITH_RSA = sequence(der(0x06, Buffer.from('2a864886f70d01010b', 'hex')), der(0x05, Buffer.alloc(0)))

export interface TestSnsCertificate {
  readonly pem: string
  readonly privateKey: KeyObject
}

/** A self-signed certificate of a new key, valid between the two dates. */
export function testCertificate(notBefore: Date, notAfter: Date): TestSnsCertificate {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const name = sequence(
    der(0x31, sequence(der(0x06, Buffer.from('550403', 'hex')), der(0x0c, Buffer.from('sns.amazonaws.com'))))
  )
  const toBeSigned = sequence(
    der(0xa0, der(0x02, Buffer.from([2]))),
    der(0x02, Buffer.from([1])),
    SHA256_WITH_RSA,
    name,
    sequence(utcTime(notBefore), utcTime(notAfter)),
    name,
    publicKey.export({ type: 'spki', format: 'der' })
  )
  const signature = createSign('RSA-SHA256').update(toBeSigned).sign(privateKey)
  const certificate = sequence(toBeSigned, SHA256_WITH_RSA, der(0x03, Buffer.concat([Buffer.from([0]), signature])))
  const body = certificate.toString('base64').replace(/(.{64})/g, '$1\n')
  return { pem: `-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`, privateKey }
}

export const TEST_TOPIC = 'arn:aws:sns:eu-central-1:123456789012:quaerentor-production-email-events'
export const TEST_CERTIFICATE_URL =
  'https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-0123456789abcdef.pem'

const SIGNED: Readonly<Record<string, readonly string[]>> = {
  Notification: ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type'],
  SubscriptionConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type'],
  UnsubscribeConfirmation: ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
}

/** A message of SNS of a type, signed by the key with the version's digest (`1` is SHA1, `2` is SHA256). */
export function signedMessage(
  privateKey: KeyObject,
  fields: Record<string, string>,
  version: '1' | '2' = '2'
): Record<string, string> {
  const message: Record<string, string> = {
    MessageId: '22b80b92-fdea-4c2c-8f9d-bdfb0c7bf324',
    Timestamp: '2026-12-24T10:00:00.000Z',
    TopicArn: TEST_TOPIC,
    ...fields
  }
  const text = (SIGNED[message.Type ?? ''] ?? [])
    .filter((name) => message[name] !== undefined)
    .map((name) => `${name}\n${String(message[name])}\n`)
    .join('')
  const signature = createSign(version === '1' ? 'RSA-SHA1' : 'RSA-SHA256')
    .update(text)
    .sign(privateKey, 'base64')
  return {
    ...message,
    SignatureVersion: version,
    Signature: signature,
    SigningCertURL: TEST_CERTIFICATE_URL
  }
}
