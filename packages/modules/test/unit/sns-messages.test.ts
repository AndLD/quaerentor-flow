import { afterEach, describe, expect, it, jest } from '@jest/globals'
import {
  isSnsCertificateUrl,
  isSnsConfirmationUrl,
  type SnsCertificates,
  SnsMessages
} from '../../src/notifications/application/sns-messages.js'
import { FetchedSnsCertificates } from '../../src/notifications/infrastructure/sns-certificates.js'
import { emailEventsOf } from '../../src/notifications/infrastructure/email-events-settings.js'
import {
  signedMessage,
  TEST_CERTIFICATE_URL,
  TEST_TOPIC,
  testCertificate
} from '../support/notifications/sns-signing.js'

const NOW = new Date('2026-12-24T12:00:00Z')
const clock = { now: () => NOW }
const valid = testCertificate(new Date('2026-01-01T00:00:00Z'), new Date('2027-12-31T00:00:00Z'))
const notification = { Type: 'Notification', Message: '{"eventType":"Delivery"}', Subject: 'Amazon SES Email Event' }
const confirmation = {
  Type: 'SubscriptionConfirmation',
  Message: 'You have chosen to subscribe',
  SubscribeURL: 'https://sns.eu-central-1.amazonaws.com/?Action=ConfirmSubscription&Token=1',
  Token: '2336412f37'
}

const without = (message: Record<string, string>, name: string): Record<string, string> =>
  Object.fromEntries(Object.entries(message).filter(([key]) => key !== name))

function verifierOf(pem = valid.pem, topic = TEST_TOPIC): { messages: SnsMessages; asked: string[] } {
  const asked: string[] = []
  const certificates: SnsCertificates = {
    pemAt: (url) => {
      asked.push(url)
      return Promise.resolve(pem)
    }
  }
  return { messages: new SnsMessages(topic, certificates, clock), asked }
}

describe('the check of a message of SNS', () => {
  it.each(['1', '2'] as const)(
    "takes a notification and a confirmation of the service's topic signed with version %s",
    async (version) => {
      const { messages } = verifierOf()

      for (const fields of [
        notification,
        confirmation,
        { ...confirmation, Type: 'UnsubscribeConfirmation' },
        { ...notification, Subject: undefined }
      ]) {
        const message = signedMessage(
          valid.privateKey,
          JSON.parse(JSON.stringify(fields)) as Record<string, string>,
          version
        )
        await expect(messages.verify(message)).resolves.toMatchObject({ ok: true, message: { Type: fields.Type } })
      }
    }
  )

  it('refuses a message changed after it was signed, in any field the signature covers', async () => {
    const { messages } = verifierOf()
    const message = signedMessage(valid.privateKey, notification)

    for (const field of ['Message', 'MessageId', 'Subject', 'Timestamp']) {
      await expect(messages.verify({ ...message, [field]: `${String(message[field])}!` })).resolves.toEqual({
        ok: false,
        reason: 'signature'
      })
    }
    // A subject added to a message that was signed without one
    const plain = signedMessage(valid.privateKey, { ...notification, Subject: undefined } as never)
    await expect(messages.verify({ ...plain, Subject: 'added' })).resolves.toEqual({ ok: false, reason: 'signature' })
    await expect(
      messages.verify({
        ...signedMessage(valid.privateKey, confirmation),
        SubscribeURL: 'https://sns.eu-central-1.amazonaws.com/?Token=2'
      })
    ).resolves.toEqual({ ok: false, reason: 'signature' })
  })

  it('refuses a message signed by another key, or with the digest of the other version', async () => {
    const { messages } = verifierOf()
    const other = testCertificate(new Date('2026-01-01T00:00:00Z'), new Date('2027-12-31T00:00:00Z'))

    await expect(messages.verify(signedMessage(other.privateKey, notification))).resolves.toEqual({
      ok: false,
      reason: 'signature'
    })
    await expect(
      messages.verify({ ...signedMessage(valid.privateKey, notification, '2'), SignatureVersion: '1' })
    ).resolves.toEqual({
      ok: false,
      reason: 'signature'
    })
    await expect(
      messages.verify({ ...signedMessage(valid.privateKey, notification), SignatureVersion: '3' })
    ).resolves.toEqual({
      ok: false,
      reason: 'shape'
    })
    await expect(
      messages.verify({ ...signedMessage(valid.privateKey, notification), Signature: '%%%' })
    ).resolves.toEqual({
      ok: false,
      reason: 'signature'
    })
  })

  it('refuses a message of another topic, before it fetches any certificate', async () => {
    const { messages, asked } = verifierOf()
    const another = signedMessage(valid.privateKey, {
      ...notification,
      TopicArn: 'arn:aws:sns:eu-central-1:999999999999:other'
    })

    await expect(messages.verify(another)).resolves.toEqual({ ok: false, reason: 'topic' })
    // The service's topic is not set: nothing is taken
    await expect(
      verifierOf(valid.pem, '').messages.verify(signedMessage(valid.privateKey, notification))
    ).resolves.toEqual({
      ok: false,
      reason: 'topic'
    })
    expect(asked).toEqual([])
  })

  it('refuses a certificate from any host but Amazon SNS, before it fetches it', async () => {
    const { messages, asked } = verifierOf()
    const signed = signedMessage(valid.privateKey, notification)

    for (const address of [
      'https://evil.example/SimpleNotificationService-0123456789abcdef.pem',
      'http://sns.eu-central-1.amazonaws.com/SimpleNotificationService-0123456789abcdef.pem',
      'https://sns.eu-central-1.amazonaws.com.evil.example/SimpleNotificationService-0123456789abcdef.pem',
      'https://sns.eu-central-1.amazonaws.com@evil.example/SimpleNotificationService-0123456789abcdef.pem',
      'https://sns.eu-central-1.amazonaws.com:8443/SimpleNotificationService-0123456789abcdef.pem',
      'https://s3.eu-central-1.amazonaws.com/SimpleNotificationService-0123456789abcdef.pem',
      'https://sns.eu-central-1.amazonaws.com/other.pem',
      `${TEST_CERTIFICATE_URL}?Action=GetEndpointAttributes&X-Amz-Signature=0`,
      `${TEST_CERTIFICATE_URL}#fragment`,
      'https://sns.eu-central-1.amazonaws.com/',
      'not an address'
    ])
      await expect(messages.verify({ ...signed, SigningCertURL: address })).resolves.toEqual({
        ok: false,
        reason: 'certificate-url'
      })
    expect(asked).toEqual([])
    await expect(messages.verify(signed)).resolves.toMatchObject({ ok: true })
    expect(asked).toEqual([TEST_CERTIFICATE_URL])
  })

  it('refuses a certificate that is not valid now, or is not a certificate', async () => {
    const expired = testCertificate(new Date('2025-01-01T00:00:00Z'), new Date('2026-06-01T00:00:00Z'))
    const future = testCertificate(new Date('2027-01-01T00:00:00Z'), new Date('2028-01-01T00:00:00Z'))

    for (const [pem, key] of [
      [expired.pem, expired.privateKey],
      [future.pem, future.privateKey],
      ['not a certificate', valid.privateKey]
    ] as const)
      await expect(verifierOf(pem).messages.verify(signedMessage(key, notification))).resolves.toEqual({
        ok: false,
        reason: 'certificate'
      })
  })

  it('refuses what is not a message of SNS, and lets a failure to reach the certificate go', async () => {
    const { messages } = verifierOf()
    const signed = signedMessage(valid.privateKey, notification)
    const unsigned = without(signed, 'Signature')

    for (const raw of [null, 'text', {}, unsigned, { ...signed, Type: 'Other' }, { ...signed, Message: 1 }])
      await expect(messages.verify(raw)).resolves.toEqual({ ok: false, reason: 'shape' })
    // A confirmation with no token cannot be signed by the rules
    const noToken = without(signedMessage(valid.privateKey, confirmation), 'Token')
    await expect(messages.verify(noToken)).resolves.toEqual({ ok: false, reason: 'shape' })

    const down = new SnsMessages(TEST_TOPIC, { pemAt: () => Promise.reject(new Error('unreachable')) }, clock)
    await expect(down.verify(signed)).rejects.toThrow('unreachable')
  })
})

describe('the addresses of Amazon SNS', () => {
  it('are https and a host of SNS in a region, and the certificate is a file of it', () => {
    expect(isSnsConfirmationUrl('https://sns.eu-west-1.amazonaws.com/?Action=ConfirmSubscription&Token=1')).toBe(true)
    expect(isSnsConfirmationUrl('https://sns.cn-north-1.amazonaws.com.cn/?Token=1')).toBe(true)
    expect(isSnsCertificateUrl(TEST_CERTIFICATE_URL)).toBe(true)
    for (const address of [
      'https://evil.example/?Action=ConfirmSubscription',
      'http://sns.eu-west-1.amazonaws.com/',
      'https://sns.eu-west-1.amazonaws.com.evil.example/',
      'https://sns.eu-west-1.amazonaws.com@evil.example/',
      'https://user:pass@sns.eu-west-1.amazonaws.com/',
      'https://sns.s3.amazonaws.com/',
      ''
    ])
      expect(isSnsConfirmationUrl(address)).toBe(false)
  })
})

describe('the certificates of SNS fetched', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('are asked without following a redirect, with a time limit, and kept in memory', async () => {
    const fetched = jest.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(valid.pem)))
    let now = 0
    const certificates = new FetchedSnsCertificates(() => now)

    await expect(certificates.pemAt(TEST_CERTIFICATE_URL)).resolves.toBe(valid.pem)
    await expect(certificates.pemAt(TEST_CERTIFICATE_URL)).resolves.toBe(valid.pem)
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(fetched).toHaveBeenCalledWith(
      TEST_CERTIFICATE_URL,
      expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) })
    )
    now += 2 * 60 * 60 * 1000
    await certificates.pemAt(TEST_CERTIFICATE_URL)
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it('are refused when the host does not give one, or gives too much, and the kept ones are few', async () => {
    const fetched = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => Promise.resolve(new Response('no', { status: 403 })))
      .mockImplementationOnce(() => Promise.resolve(new Response('x'.repeat(20 * 1024))))
      .mockImplementation(() => Promise.resolve(new Response(valid.pem)))
    const certificates = new FetchedSnsCertificates()

    await expect(certificates.pemAt(TEST_CERTIFICATE_URL)).rejects.toThrow('403')
    await expect(certificates.pemAt(TEST_CERTIFICATE_URL)).rejects.toThrow('too big')
    // A body that is no certificate is refused and not kept
    fetched.mockImplementationOnce(() => Promise.resolve(new Response('not a certificate')))
    await expect(certificates.pemAt(TEST_CERTIFICATE_URL)).rejects.toThrow()
    await expect(certificates.pemAt(TEST_CERTIFICATE_URL)).resolves.toBe(valid.pem)
    for (let i = 0; i < 20; i += 1)
      await certificates.pemAt(`https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-${String(i)}.pem`)
    await certificates.pemAt('https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-0.pem')
    expect(fetched).toHaveBeenCalledTimes(25)
  })
})

describe('the settings of the route of the events', () => {
  const secret = 'a'.repeat(43)

  it('are none, or the secret with the topic that is in the region of SES', () => {
    expect(emailEventsOf({ secret: '', topicArn: '', region: '' })).toEqual({ secret: '', topicArn: '' })
    expect(emailEventsOf({ secret, topicArn: TEST_TOPIC, region: 'eu-central-1' })).toEqual({
      secret,
      topicArn: TEST_TOPIC
    })
    expect(emailEventsOf({ secret, topicArn: TEST_TOPIC, region: '' })).toEqual({ secret, topicArn: TEST_TOPIC })
  })

  it('refuse a secret with no topic, which would leave the route open, and the rest that cannot work', () => {
    expect(() => emailEventsOf({ secret, topicArn: '', region: 'eu-central-1' })).toThrow(
      'EMAIL_EVENTS_TOPIC_ARN: needed'
    )
    expect(() => emailEventsOf({ secret: '', topicArn: TEST_TOPIC, region: '' })).toThrow('EMAIL_EVENTS_SECRET: needed')
    expect(() => emailEventsOf({ secret, topicArn: 'quaerentor-production-email-events', region: '' })).toThrow(
      'an SNS topic ARN'
    )
    expect(() => emailEventsOf({ secret, topicArn: TEST_TOPIC, region: 'eu-west-1' })).toThrow(
      'in the region of SES_REGION'
    )
  })
})
