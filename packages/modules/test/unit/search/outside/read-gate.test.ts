import { ReadGate } from '../../../../src/search/application/read-gate.js'

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('the bound on what is read at once (28.3)', () => {
  it('lets in as many as its size with no wait, and keeps the others in the order they came', async () => {
    const gate = new ReadGate(2)
    const order: string[] = []
    const first = await gate.enter()
    const second = await gate.enter()
    const third = gate.enter().then((leave) => {
      order.push('third')
      return leave
    })
    const fourth = gate.enter().then((leave) => {
      order.push('fourth')
      return leave
    })
    await tick()

    expect(gate.readers).toBe(2)
    expect(gate.waits).toBe(2)
    expect(order).toEqual([])

    first()
    await tick()
    expect(order).toEqual(['third'])
    ;(await third)()
    await tick()
    expect(order).toEqual(['third', 'fourth'])
    second()
    ;(await fourth)()
    expect(gate.readers).toBe(0)
    expect(gate.peak).toBe(2)
  })

  it('counts a place that is left twice once', async () => {
    const gate = new ReadGate(1)
    const leave = await gate.enter()
    const next = gate.enter()
    leave()
    leave()
    ;(await next)()
    expect(gate.readers).toBe(0)
    await gate.enter()
    expect(gate.readers).toBe(1)
  })
})
