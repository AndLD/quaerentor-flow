import { randomUUID } from 'node:crypto'
import { InvitationLinks } from '../../src/bot-invitations/application/invitation-links.js'
import { maskEmail } from '../../src/bot-invitations/application/mask-email.js'
import { FakeCipher } from '../support/fake-cipher.js'

describe('the links of the invitations to a bot (task 22.3)', () => {
  const links = new InvitationLinks(new FakeCipher(), 'https://flow.test')

  it('stand for the invitation they were made for, and can be made again', () => {
    const id = randomUUID()

    expect(links.read(links.tokenOf(id))).toBe(id)
    expect(links.read(links.tokenOf(id))).toBe(id)
    // The address has no dot, so that the website's proxy sees a page and not a file, and the page writes the dots back
    const url = links.urlOf(links.tokenOf(id), 'uk')
    expect(url.startsWith('https://flow.test/uk/app/invitations/')).toBe(true)
    expect(url.split('/').pop()).not.toContain('.')
    expect(links.read(decodeURIComponent(url.split('/').pop() ?? '').replaceAll('~', '.'))).toBe(id)
  })

  it('stand for nothing when they were not made here, were changed, or are another invitation’s', () => {
    const id = randomUUID()
    const other = randomUUID()
    const token = links.tokenOf(id)
    const [, sealed = ''] = token.split(/\.(.*)/s)

    expect(links.read('')).toBeNull()
    expect(links.read('no-dot')).toBeNull()
    expect(links.read(`${id}.`)).toBeNull()
    expect(links.read(`not-an-id.${sealed}`)).toBeNull()
    expect(links.read(`${other}.${sealed}`)).toBeNull()
    expect(links.read(`${id}.${sealed}x`)).toBeNull()
    // Any other word sealed for the place is not an invitation's
    const place = { table: 'bot_invitations', rowId: id, field: 'link' }
    expect(links.read(`${id}.${new FakeCipher().encrypt('bots_and_runs', place)}`)).toBeNull()
  })
})

describe('the links, when the key itself fails', () => {
  it('lets a failure that is not a refusal of the link through, and takes it for nothing only when the link is not the key’s', () => {
    const broken = new InvitationLinks(
      {
        encrypt: () => '',
        decrypt: () => {
          throw new Error('the key is gone')
        }
      },
      'https://flow.test'
    )

    expect(() => broken.read(`${randomUUID()}.sealed`)).toThrow('the key is gone')
  })
})

describe('the masked address of an invitation', () => {
  it('hides all of the address but its first letters and the end of its host', () => {
    expect(maskEmail('bea@example.com')).toBe('b***@e***.com')
    expect(maskEmail('x@y.co.uk')).toBe('x***@y***.uk')
    expect(maskEmail('someone@localhost')).toBe('s***@l***')
    expect(maskEmail('nonsense')).toBe('***')
  })
})
