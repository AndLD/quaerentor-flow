/** @jest-environment node */
import { portsOf } from '../../e2e/support/ports'

const MAIN = '/home/dev/quaerentor-flow/apps/web/e2e/support'
const WORKTREE = '/home/dev/quaerentor-flow/.claude/worktrees/other/apps/web/e2e/support'

describe('the ports of an end-to-end run', () => {
  it('are the same every time for one checkout, so that every process of a run agrees', () => {
    expect(portsOf(MAIN)).toEqual(portsOf(MAIN))
  })

  it('differ between two checkouts, so that one never tests the servers of the other', () => {
    const own = Object.values(portsOf(MAIN))
    const other = Object.values(portsOf(WORKTREE))

    expect(own.filter((port) => other.includes(port))).toEqual([])
  })

  it('are eight different ports below the range of outgoing connections', () => {
    const ports = Object.values(portsOf(WORKTREE))

    expect(new Set(ports).size).toBe(8)
    expect(Math.min(...ports)).toBeGreaterThanOrEqual(20000)
    expect(Math.max(...ports)).toBeLessThan(49152)
  })

  it('start at the base named by hand', () => {
    expect(portsOf(MAIN, '3100')).toMatchObject({ edge: 3100, api: 3101, runnerHealth: 3106, supportWeb: 3107 })
    expect(portsOf(MAIN, '')).toEqual(portsOf(MAIN))
  })

  it.each(['80', '70000', '3100.5', 'free'])('refuse the base "%s"', (base) => {
    expect(() => portsOf(MAIN, base)).toThrow('E2E_PORT_BASE')
  })
})
