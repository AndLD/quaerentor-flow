import ErrorPage from '../../src/app/[locale]/error'
import { renderIn } from './render'

const mockReport = jest.fn()
jest.mock('../../src/lib/errors/browser-reporter', () => ({
  reportFromBrowser: (error: unknown) => {
    mockReport(error)
  }
}))

describe('the error page of the website (task 18.7)', () => {
  it('reports an error of the page itself', () => {
    const error = new Error('the page broke')

    renderIn('en', <ErrorPage error={error} reset={() => undefined} />)

    expect(mockReport).toHaveBeenCalledWith(error)
  })

  it('leaves an error of the server to the server, which reported it with its real message', () => {
    mockReport.mockClear()

    renderIn(
      'en',
      <ErrorPage error={Object.assign(new Error('Server error'), { digest: '123' })} reset={() => undefined} />
    )

    expect(mockReport).not.toHaveBeenCalled()
  })
})
