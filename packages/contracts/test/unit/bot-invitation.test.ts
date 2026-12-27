import { randomUUID } from 'node:crypto'
import {
  botInvitationEmailQueue,
  botInvitationJobId,
  botInvitationJobSchema,
  inviteGuestSchema,
  INVITATIONS_PER_DAY
} from '../../src/index.js'

describe('the invitations to a bot, in the contracts (task 22.3)', () => {
  it('take an address and one of two accesses, and no text of the owner’s', () => {
    expect(inviteGuestSchema.parse({ email: ' Bea@Example.com ', access: 'editor' })).toEqual({
      email: 'Bea@Example.com',
      access: 'editor'
    })
    expect(inviteGuestSchema.safeParse({ email: 'not an address', access: 'viewer' }).success).toBe(false)
    expect(inviteGuestSchema.safeParse({ email: 'a@example.org', access: 'owner' }).success).toBe(false)
    expect(INVITATIONS_PER_DAY).toBeGreaterThan(0)
  })

  it('make a job of the id of the invitation and whether emails went out, with no address, and name it by the invitation', () => {
    const invitationId = randomUUID()

    expect(botInvitationEmailQueue.name).toBe('bot-invitation-emails')
    expect(botInvitationEmailQueue.parse({ invitationId, email: false })).toEqual({ invitationId, email: false })
    expect(botInvitationJobSchema.safeParse({ invitationId }).success).toBe(false)
    expect(() => botInvitationEmailQueue.parse({ email: true })).toThrow()
    expect(botInvitationJobId(invitationId)).toBe(`invitation-${invitationId}`)
  })
})
