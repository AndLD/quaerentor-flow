import { resultOf, stepOf } from '../../../../src/search/infrastructure/outside/fetcher-protocol.js'

describe('what the main server and a fetching server say to each other', () => {
  it('reads a step, and refuses what is not one', () => {
    expect(
      stepOf(JSON.stringify({ method: 'GET', url: 'https://a.example/', headers: { accept: 'x' }, maxAnswerBytes: 10 }))
    ).toEqual({
      method: 'GET',
      url: 'https://a.example/',
      headers: { accept: 'x' },
      maxAnswerBytes: 10
    })
    for (const bad of [
      'nonsense',
      '[]',
      '{"method":"PUT","url":"https://a.example/","headers":{}}',
      '{"method":"GET","url":1,"headers":{}}',
      '{"method":"GET","url":"https://a.example/","headers":{"a":1}}',
      '{"method":"GET","url":"https://a.example/","headers":{},"body":1}',
      '{"method":"GET","url":"https://a.example/","headers":{},"maxAnswerBytes":0}'
    ]) {
      expect(stepOf(bad)).toBeUndefined()
    }
  })

  it('reads an answer, a refusal that a guard made and a failure, and refuses what a fetching server would never say', () => {
    expect(
      resultOf(
        JSON.stringify({
          result: 'answer',
          answer: { status: 200, contentType: 'x', body: 'b', retryAfterMs: 5, location: 'l' }
        })
      )
    ).toEqual({
      result: 'answer',
      answer: { status: 200, contentType: 'x', body: 'b', retryAfterMs: 5, location: 'l' }
    })
    expect(resultOf(JSON.stringify({ result: 'refused', refusal: 'too-large', host: 'a.example' }))).toEqual({
      result: 'refused',
      refusal: 'too-large',
      host: 'a.example'
    })
    expect(resultOf(JSON.stringify({ result: 'failed', reason: 'r', status: 429, retryAfterMs: 9 }))).toEqual({
      result: 'failed',
      reason: 'r',
      status: 429,
      retryAfterMs: 9
    })
    for (const bad of [
      'nonsense',
      '[]',
      '{"result":"answer","answer":{"status":"200","contentType":"","body":""}}',
      '{"result":"answer"}',
      '{"result":"refused","refusal":"because","host":"a"}',
      '{"result":"refused","refusal":"timeout"}',
      '{"result":"failed"}',
      '{"result":"other"}'
    ]) {
      expect(resultOf(bad)).toBeUndefined()
    }
  })
})
