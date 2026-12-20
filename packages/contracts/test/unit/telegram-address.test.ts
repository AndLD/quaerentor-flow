import { destinationSchema, telegramTargetOf } from '../../src/index.js'

const channelOf = (channel: string): boolean => destinationSchema.shape.channel.safeParse(channel).success

describe('the address of a destination on Telegram', () => {
  it.each([
    ['@news_channel', { chat: '@news_channel' }],
    ['-1001234567890', { chat: '-1001234567890' }],
    ['-1001234567890/42', { chat: '-1001234567890', topic: 42 }],
    ['@news_group/7', { chat: '@news_group', topic: 7 }],
    ['-1001234567890/10', { chat: '-1001234567890', topic: 10 }]
  ])('takes %s', (address, target) => {
    expect(channelOf(address)).toBe(true)
    expect(telegramTargetOf(address)).toEqual(target)
  })

  it.each([
    '-1001234567890/',
    '-1001234567890/0',
    '-1001234567890/1',
    '-1001234567890/007',
    '-1001234567890/4/2',
    '-1001234567890/-4',
    '-1001234567890/12345678901',
    '/42'
  ])('refuses %s', (address) => {
    expect(channelOf(address)).toBe(false)
  })
})
