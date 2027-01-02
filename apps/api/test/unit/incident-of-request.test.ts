import { jest } from '@jest/globals'
import { Logger } from '@nestjs/common'
import type { IncidentSignal } from '@quaerentor/kernel'
import { ApiExceptionFilter, incidentOfRequest } from '../../src/http/api-exception.filter.js'

const at = new Date(Date.UTC(2027, 0, 10, 12, 0))
const BOT = '00000000-0000-4000-8000-0000000000B1'

describe('the incident of a failed request (task 18.3)', () => {
  it('names a request with no route, no method and no user by what is left', () => {
    expect(incidentOfRequest(new TypeError('x'), {}, at)).toEqual({
      source: 'request',
      kind: 'TypeError',
      place: 'ANY:unmatched',
      at
    })
  })

  it('takes only ids for the user and the bot, the bot’s in small letters, and puts out of the route what no fingerprint holds', () => {
    const request = {
      method: 'POST',
      route: { path: '/api/bots/:botId/*rest' },
      params: { botId: BOT },
      user: { id: 42 }
    }

    expect(incidentOfRequest(new Error('x'), request, at)).toEqual({
      source: 'request',
      kind: 'Error',
      place: 'POST:/api/bots/:botId/_rest',
      botId: BOT.toLowerCase(),
      at
    })
  })

  it('tells of nothing, and still answers, when the request cannot be read', () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    const report = jest.fn<(signal: IncidentSignal) => void>()
    const json = jest.fn()
    const host = {
      switchToHttp: () => ({
        getRequest: () => {
          throw new Error('no request')
        },
        getResponse: () => ({ status: () => ({ json }) })
      })
    }

    new ApiExceptionFilter(undefined, { report }).catch(new TypeError('x'), host as never)

    expect(report).not.toHaveBeenCalled()
    expect(json).toHaveBeenCalledWith({ code: 'internal', message: 'The request failed' })
  })
})
