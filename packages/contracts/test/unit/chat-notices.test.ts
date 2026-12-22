import { chatNoticeQueue } from '../../src/notifications/chat-notices.js'

describe('the queue of the notices of the private chat', () => {
  const userId = '00000000-0000-4000-8000-0000000000a1'

  it('takes the id of a user, a kind and what the event names; no chat and no text', () => {
    expect(
      chatNoticeQueue.parse({
        userId,
        kind: 'post.awaits_review',
        params: { botId: 'b', until: '2026-12-23T10:00:00Z' }
      })
    ).toEqual({ userId, kind: 'post.awaits_review', params: { botId: 'b', until: '2026-12-23T10:00:00Z' } })
    expect(chatNoticeQueue.parse({ userId, kind: 'post.awaits_review' })).toEqual({
      userId,
      kind: 'post.awaits_review',
      params: {}
    })
  })

  it('refuses a user that is not an id and a kind that is none', () => {
    expect(() => chatNoticeQueue.parse({ userId: 'ann@example.com', kind: 'post.awaits_review' })).toThrow('Invalid')
    expect(() => chatNoticeQueue.parse({ userId, kind: 'anything' })).toThrow('Invalid')
  })
})
