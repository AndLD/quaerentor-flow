import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handler } from './index.mjs'

/** An event of Cognito's custom-message trigger. */
const eventOf = (triggerSource, userAttributes) => ({
  triggerSource,
  request: { userAttributes, codeParameter: '{####}' },
  response: { emailSubject: null, emailMessage: null }
})

test('every email of a code is written in the language of the person, with the place of the code', async () => {
  for (const trigger of ['SignUp', 'ResendCode', 'ForgotPassword', 'UpdateUserAttribute', 'VerifyUserAttribute']) {
    const english = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'en' }))).response
    const ukrainian = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'uk' }))).response

    assert.match(english.emailMessage, /code.*\{####\}/)
    assert.match(ukrainian.emailMessage, /код.*\{####\}/)
    assert.notEqual(english.emailSubject, ukrainian.emailSubject)
  }
})

test('a person with no language, or one the service does not speak, gets Ukrainian', async () => {
  for (const attributes of [{}, { locale: 'fr' }]) {
    assert.match((await handler(eventOf('CustomMessage_SignUp', attributes))).response.emailSubject, /підтвердьте/)
  }
})

test('an event of another kind keeps the words of Cognito', async () => {
  const event = eventOf('CustomMessage_AdminCreateUser', { locale: 'en' })

  assert.deepEqual((await handler(event)).response, { emailSubject: null, emailMessage: null })
})
