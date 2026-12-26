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

test('every email of a code in Russian has no Ukrainian letters, the place of the code and its own words', async () => {
  const TRIGGERS = ['SignUp', 'ResendCode', 'ForgotPassword', 'UpdateUserAttribute', 'VerifyUserAttribute']
  for (const trigger of TRIGGERS) {
    const russian = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'ru' }))).response
    const ukrainian = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'uk' }))).response
    const english = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'en' }))).response

    assert.match(russian.emailMessage, /Ваш код.*<b>\{####\}<\/b>/)
    assert.match(russian.emailSubject, /^Quaerentor Flow: /)
    assert.doesNotMatch(`${russian.emailSubject} ${russian.emailMessage}`, /[іїєґІЇЄҐ]/)
    assert.notEqual(russian.emailSubject, ukrainian.emailSubject)
    assert.notEqual(russian.emailMessage, ukrainian.emailMessage)
    assert.notEqual(russian.emailSubject, english.emailSubject)
  }
})

test('every email of a code in French is in French, formal, with the place of the code and no Cyrillic letter (task 26.2)', async () => {
  const TRIGGERS = ['SignUp', 'ResendCode', 'ForgotPassword', 'UpdateUserAttribute', 'VerifyUserAttribute']
  for (const trigger of TRIGGERS) {
    const french = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'fr' }))).response
    const english = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'en' }))).response

    assert.match(french.emailMessage, /Votre code.*<b>\{####\}<\/b>/)
    assert.match(french.emailSubject, /^Quaerentor Flow\u202f: /)
    assert.doesNotMatch(`${french.emailSubject} ${french.emailMessage}`, /\p{Script=Cyrillic}/u)
    assert.notEqual(french.emailSubject, english.emailSubject)
    assert.notEqual(french.emailMessage, english.emailMessage)
  }
})

test('a person with no language, or one the service does not speak, gets Ukrainian', async () => {
  for (const attributes of [{}, { locale: 'ja' }, { locale: 'RU' }]) {
    assert.match((await handler(eventOf('CustomMessage_SignUp', attributes))).response.emailSubject, /підтвердьте/)
  }
})

test('every email of a code in Polish has its own words, the place of the code and no other language’s letters (task 26.4)', async () => {
  for (const trigger of ['SignUp', 'ResendCode', 'ForgotPassword', 'UpdateUserAttribute', 'VerifyUserAttribute']) {
    const polish = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'pl' }))).response
    const english = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'en' }))).response

    assert.match(polish.emailMessage, /Twój kod.*<b>\{####\}<\/b>/)
    assert.match(polish.emailSubject, /^Quaerentor Flow: /)
    assert.doesNotMatch(`${polish.emailSubject} ${polish.emailMessage}`, /\p{Script=Cyrillic}/u)
    assert.notEqual(polish.emailSubject, english.emailSubject)
    assert.notEqual(polish.emailMessage, english.emailMessage)
  }
})

test('an event of another kind keeps the words of Cognito', async () => {
  const event = eventOf('CustomMessage_AdminCreateUser', { locale: 'en' })

  assert.deepEqual((await handler(event)).response, { emailSubject: null, emailMessage: null })
})

test('every email of a code in German is in German, formal, with the place of the code and no Cyrillic letter (task 26.3)', async () => {
  for (const trigger of ['SignUp', 'ResendCode', 'ForgotPassword', 'UpdateUserAttribute', 'VerifyUserAttribute']) {
    const english = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'en' }))).response
    const german = (await handler(eventOf(`CustomMessage_${trigger}`, { locale: 'de' }))).response

    assert.notEqual(german.emailSubject, english.emailSubject)
    assert.match(german.emailMessage, /code.*<b>\{####\}<\/b>/i)
    assert.match(german.emailMessage, /Ihr|Ihre/)
    assert.doesNotMatch(`${german.emailSubject} ${german.emailMessage}`, /\p{Script=Cyrillic}/u)
  }
})
