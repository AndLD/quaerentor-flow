import { API_ERROR_CODE } from '@quaerentor/contracts'
import { failureOf, NETWORK_FAILURE } from '../../src/lib/forms/failure'
import { FAILURE_TEXT } from '../../src/lib/forms/failure-text'
import { LOCALES } from '../../src/i18n/locales'
import { messages } from '../../src/i18n/messages'

describe('the texts of the failures of a request', () => {
  it('have one for every code of the API and for no answer, in every language', () => {
    expect(Object.keys(FAILURE_TEXT).sort()).toEqual([...Object.values(API_ERROR_CODE), NETWORK_FAILURE].sort())
    for (const locale of LOCALES) {
      for (const key of Object.values(FAILURE_TEXT)) expect(messages[locale].Errors[key].length).toBeGreaterThan(0)
    }
  })

  it('read the code of an error answer, and take any other answer for an internal error', () => {
    expect(failureOf({ code: 'code_refused', message: 'x' })).toBe('code_refused')
    expect(failureOf('<html>')).toBe('internal')
    expect(failureOf(undefined)).toBe('internal')
  })
})
