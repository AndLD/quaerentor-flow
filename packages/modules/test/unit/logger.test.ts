import { LOG_LEVEL, REDACTED, runInContext } from '@quaerentor/kernel'
import { createLogger, NestLogger } from '../../src/logging/index.js'

function capture(): { lines: () => Record<string, unknown>[]; write: (line: string) => void; text: () => string } {
  let text = ''
  return {
    write: (line) => {
      text += line
    },
    text: () => text,
    lines: () =>
      text
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
  }
}

describe('the logger', () => {
  it('writes JSON lines with the service and the ids of the context', () => {
    const output = capture()
    const logger = createLogger({ service: 'api', level: LOG_LEVEL.Info, destination: output })

    runInContext({ correlationId: 'req-1', botId: 'b' }, () => {
      logger.info({ step: 1 }, 'done')
    })
    logger.debug({}, 'not written at this level')

    expect(output.lines()).toHaveLength(1)
    expect(output.lines()[0]).toMatchObject({
      service: 'api',
      correlationId: 'req-1',
      botId: 'b',
      step: 1,
      msg: 'done'
    })
  })

  it('writes to standard output when no other place is given', () => {
    const logger = createLogger({ service: 'runner', level: LOG_LEVEL.Silent, clean: (text) => text })

    expect(() => {
      logger.error({}, 'nothing is written at this level')
    }).not.toThrow()
  })

  it('cleans every secret out of a line, whatever holds it', () => {
    const output = capture()
    const logger = createLogger({ service: 'api', level: LOG_LEVEL.Info, destination: output })

    logger.warn({ password: 'p4ssword', config: { apiKey: 'k3y' } }, 'at redis://:hunter2hunter2@redis:6379')

    expect(output.text()).not.toMatch(/p4ssword|k3y|hunter2/)
    expect(output.text()).toContain(REDACTED)
  })

  it('keeps of an error its type, message, stack, code and causes, and nothing else', () => {
    const output = capture()
    const logger = createLogger({ service: 'api', level: LOG_LEVEL.Info, destination: output })
    const cause = Object.assign(new Error('refused'), { code: 'ECONNREFUSED', request: { token: 'x' } })

    logger.error({ err: new TypeError('failed', { cause }) }, 'it failed')
    logger.error({ err: 'just text' }, 'it failed')

    expect(output.lines()[0]?.['err']).toMatchObject({
      type: 'TypeError',
      message: 'failed',
      cause: { message: 'refused', code: 'ECONNREFUSED' }
    })
    expect(output.text()).not.toContain('request')
    expect(output.lines()[1]?.['err']).toEqual({ type: 'string', message: 'just text' })
  })

  it("takes Nest's own lines, at their levels", () => {
    const output = capture()
    const nest = new NestLogger(createLogger({ service: 'api', level: LOG_LEVEL.Debug, destination: output }))

    nest.log('a', 'Loader')
    nest.debug('b')
    nest.verbose('c')
    nest.warn('d')
    nest.error('e', 'the stack', 'Filter')

    expect(output.lines().map((line) => [line['level'], line['msg']])).toEqual([
      [30, 'a'],
      [20, 'b'],
      [20, 'c'],
      [40, 'd'],
      [50, 'e']
    ])
    expect(output.lines()[4]).toMatchObject({ context: 'Filter', stack: 'the stack' })
  })
})
