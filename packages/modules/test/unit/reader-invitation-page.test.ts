import 'reflect-metadata'
import { jest } from '@jest/globals'
import { NotFoundException } from '@nestjs/common'
import type { ReaderLinks, ReadLink } from '../../src/readers/index.js'
import { ReaderInvitationPageController } from '../../src/readers/interfaces/reader-invitation-page.controller.js'

// The route that the page of an invitation reads a link by (task 27.5); its whole way through the API is in the API's own end-to-end test.

const WORKING: ReadLink = { language: 'uk', botName: 'Energy', telegramUrl: 'https://t.me/flow_bot?start=abc' }

const controllerOf = (read: ReaderLinks['read']): ReaderInvitationPageController =>
  new ReaderInvitationPageController({ read } as unknown as ReaderLinks)

describe('the reading of an invitation link for its page (task 27.5)', () => {
  it('gives what a link that works opens, as the readers module reads it', async () => {
    const read = jest.fn<ReaderLinks['read']>().mockResolvedValue(WORKING)

    await expect(controllerOf(read).open({ code: 'the-code' })).resolves.toEqual(WORKING)
    expect(read).toHaveBeenCalledWith('the-code')
  })

  it('answers "not found" for a link that does not work, whatever the reason, with one message', async () => {
    const answer = controllerOf(jest.fn<ReaderLinks['read']>().mockResolvedValue(null)).open({ code: 'x' })

    await expect(answer).rejects.toBeInstanceOf(NotFoundException)
    await expect(answer).rejects.toThrow('This link does not work')
  })
})
