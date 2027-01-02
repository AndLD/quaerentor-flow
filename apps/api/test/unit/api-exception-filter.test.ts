import { jest } from '@jest/globals'
import { HttpException, Logger, type ArgumentsHost } from '@nestjs/common'
import { currentContext, REPORT_PLACE, runInContext, type ErrorReporter } from '@quaerentor/kernel'
import { ZodError } from 'zod'
import { ApiExceptionFilter } from '../../src/http/api-exception.filter.js'

interface Report {
  readonly error: unknown
  readonly place: string
  readonly correlationId: string | undefined
}

function filterWithReports(): {
  filter: ApiExceptionFilter
  host: ArgumentsHost
  reports: Report[]
  answers: { status: number; body: unknown }[]
} {
  const reports: Report[] = []
  const reporter: ErrorReporter = {
    report: (error, place) => {
      reports.push({ error, place, correlationId: currentContext().correlationId })
      return null
    },
    flush: () => Promise.resolve()
  }
  const answers: { status: number; body: unknown }[] = []
  const host = hostAnswering((status, body) => {
    answers.push({ status, body })
  })
  return { filter: new ApiExceptionFilter(reporter), host, reports, answers }
}

/** The part of Nest's host that the filter uses: the response that takes a status and a body. */
function hostAnswering(answer: (status: number, body: unknown) => void): ArgumentsHost {
  const response = {
    status: (status: number) => ({
      json: (body: unknown) => {
        answer(status, body)
      }
    })
  }
  return { switchToHttp: () => ({ getResponse: () => response }) } as unknown as ArgumentsHost
}

describe('the reports of the API’s exception filter (task 18.7)', () => {
  // The filter writes the fault to Nest's log, which is not the test's business
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
  })

  it('reports an error that nothing expected, with the correlation id of its request, and still answers in the contract’s shape', () => {
    const { filter, host, reports, answers } = filterWithReports()
    const fault = new Error('a fault')

    runInContext({ correlationId: 'req-5' }, () => {
      filter.catch(fault, host)
    })

    expect(reports).toEqual([{ error: fault, place: REPORT_PLACE.Request, correlationId: 'req-5' }])
    expect(answers).toEqual([{ status: 500, body: { code: 'internal', message: 'The request failed' } }])
  })

  it('reports nothing for the API’s own refusals: a rule of the API, a missing thing, a body that is not valid', () => {
    const { filter, host, reports, answers } = filterWithReports()

    filter.catch(new HttpException('Not allowed', 403), host)
    filter.catch(new HttpException('Nothing', 404), host)
    filter.catch(new ZodError([]), host)

    expect(reports).toEqual([])
    expect(answers.map((answer) => answer.status)).toEqual([403, 404, 400])
  })

  it('answers the same when the reporter is not given, as in every test of the routes', () => {
    const answered: number[] = []

    new ApiExceptionFilter().catch(
      new Error('a fault'),
      hostAnswering((status) => {
        answered.push(status)
      })
    )

    expect(answered).toEqual([500])
  })
})
