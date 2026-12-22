import type { UsageSeries } from '@quaerentor/contracts'
import { act, fireEvent, screen } from '@testing-library/react'
import { UsageCharts } from '../../src/components/admin/usage-charts'
import { axisTop, coordinates, GAP_POINTS, latestOf, runsOf } from '../../src/lib/admin/usage-chart'
import { json, stubApi } from './api-stub'
import { renderIn } from './render'

const MEGABYTE = 1024 * 1024
const UNTIL = 1_797_854_400
const seriesOf = (span: UsageSeries['span'], values: (number | null)[], pointSeconds = 10): UsageSeries => ({
  span,
  pointSeconds,
  until: UNTIL,
  times: values.map((_, index) => UNTIL - (values.length - 1 - index) * pointSeconds),
  figures: [{ resource: 'memory', limit: 100 * MEGABYTE, values }]
})
const visibility = (state: 'visible' | 'hidden'): void => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('the points of a chart', () => {
  it('splits a line where a point was not read or more than three points of time have no sample', () => {
    const times = [0, 10, 20, 60, 70, 80]
    const runs = runsOf(times, [1, 2, null, 4, 5, 6], 10)

    expect(runs.map((run) => run.map(({ value }) => value))).toEqual([
      [1, 2],
      [4, 5, 6]
    ])
    expect(runsOf([0, 10 * GAP_POINTS], [1, 2], 10)).toHaveLength(1)
    expect(runsOf([0, 10 * GAP_POINTS + 1], [1, 2], 10)).toHaveLength(2)
    expect(runsOf([], [], 10)).toEqual([])
  })

  it('has an axis to the limit, or to a little above what is used where there is none or it is passed', () => {
    expect(axisTop([1, 2], 10)).toBe(10)
    expect(axisTop([1, 20], 10)).toBe(20)
    expect(axisTop([10, null], null)).toBeCloseTo(11)
    expect(axisTop([null], null)).toBe(1)
    expect(latestOf([1, 2, null])).toBe(2)
    expect(latestOf([null])).toBeNull()
  })

  it('puts a point at its time across the span and its value up the axis, within the chart', () => {
    const [point, late] = coordinates(
      [
        { at: UNTIL - 1800, value: 50 },
        { at: UNTIL + 99, value: 500 }
      ],
      { until: UNTIL, span: 'hour' },
      3600,
      100,
      { width: 300, height: 80 }
    )

    expect(point).toEqual({ x: 150, y: 40 })
    expect(late).toEqual({ x: 300, y: 0 })
  })
})

describe('the charts of the use of resources', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    visibility('visible')
    jest.useRealTimers()
  })

  it('shows the value of now in words, and takes the new samples every 10 seconds with no reload', async () => {
    const reads = stubApi({
      'GET /api/admin/dashboard/usage/hour': () =>
        json(seriesOf('hour', [40 * MEGABYTE, 41 * MEGABYTE, 42 * MEGABYTE, 43 * MEGABYTE]))
    })
    renderIn(
      'en',
      <UsageCharts initial={seriesOf('hour', [40 * MEGABYTE, 41 * MEGABYTE, 42 * MEGABYTE])} timeZone="Europe/Kyiv" />
    )

    expect(screen.getByText('Now: 42 MB of 100 MB (42%)')).toBeInTheDocument()
    expect(document.querySelector('[data-points]')).toHaveAttribute('data-points', '3')
    expect(reads).toHaveLength(0)

    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000)
    })
    expect(reads).toHaveLength(1)
    expect(screen.getByText('Now: 43 MB of 100 MB (43%)')).toBeInTheDocument()
    expect(document.querySelector('[data-points]')).toHaveAttribute('data-points', '4')

    await act(async () => {
      await jest.advanceTimersByTimeAsync(20_000)
    })
    expect(reads).toHaveLength(3)
  })

  it('asks for nothing while the page is hidden, and at once when it is seen again', async () => {
    const reads = stubApi({ 'GET /api/admin/dashboard/usage/hour': () => json(seriesOf('hour', [MEGABYTE])) })
    renderIn('en', <UsageCharts initial={seriesOf('hour', [MEGABYTE])} timeZone="UTC" />)

    visibility('hidden')
    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })
    expect(reads).toHaveLength(0)

    await act(async () => {
      visibility('visible')
      await jest.advanceTimersByTimeAsync(0)
    })
    expect(reads).toHaveLength(1)
  })

  it('reads the span that is chosen at once, and keeps what it shows where the API does not answer', async () => {
    const reads = stubApi({
      'GET /api/admin/dashboard/usage/week': () => json(seriesOf('week', [5 * MEGABYTE, 6 * MEGABYTE], 840))
    })
    renderIn('en', <UsageCharts initial={seriesOf('hour', [MEGABYTE])} timeZone="UTC" />)
    expect(screen.getByRole('button', { name: 'Hour' })).toHaveAttribute('aria-pressed', 'true')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: '7 days' }))
      await jest.advanceTimersByTimeAsync(0)
    })
    expect(reads.map(({ path }) => path)).toEqual(['/api/admin/dashboard/usage/week'])
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Now: 6 MB of 100 MB (6%)')).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Day' }))
      await jest.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByText('Now: 6 MB of 100 MB (6%)')).toBeInTheDocument()
  })

  it('draws a lone sample, a gap and the limit, in Ukrainian too', () => {
    const gappy = seriesOf('day', [MEGABYTE, null, 3 * MEGABYTE, 4 * MEGABYTE, null, null, 7 * MEGABYTE], 120)
    renderIn('uk', <UsageCharts initial={gappy} timeZone="Europe/Kyiv" />)

    expect(screen.getByText('Зараз: 7 МБ із 100 МБ (7%)')).toBeInTheDocument()
    const chart = screen.getByRole('img', { name: /^Диск|Пам’ять сервера/ })
    expect(chart.querySelectorAll('polyline')).toHaveLength(1)
    // The lone samples are short strokes, and the limit is dashed
    expect(chart.querySelectorAll('line[stroke-linecap="round"]')).toHaveLength(2)
    expect(chart.querySelectorAll('line[stroke-dasharray]')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Доба' })).toHaveAttribute('aria-pressed', 'true')
  })
})
