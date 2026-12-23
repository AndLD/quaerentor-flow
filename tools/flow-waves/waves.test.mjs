// The tests of the waves of a flow (I-145): the rule of a row, the proposed map, the current wave from the repository's state, and the switch both ways.
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { flowTruth } from '../../harness/tools/lib/flow-status.mjs'
import { parseFlow } from '../../harness/tools/lib/flows.mjs'
import { readCustom } from '../harness-custom/custom.mjs'
import { gateReport, modeLines, parseArgs, run } from './cli.mjs'
import {
  areaOfPath,
  branchedIds,
  checkMap,
  parseMap,
  proposeMap,
  readTaskFile,
  runningUnits,
  statusLines,
  sumEstimates,
  unitSp,
  resolveUnit,
  waveContext,
  waveGate,
  waveStatus,
  withSwitch
} from './waves.mjs'

const FLOW = `[← Flows](./README.md)

# Flow 9 — A test flow

**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [\`flow-9-test.log.md\`](./flow-9-test.log.md)

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | \`1.1\`, \`1.2\`, \`1.3\` | — | — | 6 | — | Sonnet 5.5 | {1} |
| 2 | cut | \`1.0.0\` | 1 | — | 1 | — | Sonnet 5.5 | {2} |
| 2b | tasks | \`I-7\` | — | the owner's texts | 2 | — | Sonnet 5.5 | {2b} |
| 3 | tasks | \`2.1\`, \`2.2\` | 2 | — | 4 | — | Sonnet 5.5 | {3} |
`

const TASKS = new Map([
  ['1.1', { needs: [], sp: 3, areas: ['apps/web'] }],
  ['1.2', { needs: ['1.1'], sp: 2, areas: ['apps/web'] }],
  ['1.3', { needs: [], sp: 1, areas: ['apps/api'] }],
  ['I-7', { needs: [], sp: 2, areas: ['deploy'] }],
  ['2.1', { needs: [], sp: 2, areas: ['apps/web'] }],
  ['2.2', { needs: [], sp: null, areas: [] }]
])

const VALID = {
  flow: 9,
  waves: 'on',
  rows: [['2b'], ['1.1', '1.3'], ['1.2'], ['2'], ['2.1', '2.2']],
  areas: { 2.2: ['packages/modules'] }
}

/** The context of the test flow: `marks` are the State column, `done` and `running` the ids marked ✅ (merged) and 🟡, `tags` the versions cut. */
function context({ marks = {}, done = [], running = [], tags = [], logged = [] } = {}) {
  const text = FLOW.replace(/\{(\w+)\}/g, (_, id) => marks[id] ?? (id === '2b' ? '⏸' : '⬜'))
  const flow = parseFlow('flow-9-test.md', text)
  const statuses = new Map([...TASKS.keys()].map((id) => [id, '⬜']))
  for (const id of running) statuses.set(id, '🟡')
  for (const id of done) statuses.set(id, '✅')
  const facts = {
    statuses,
    titles: new Map(),
    merged: new Set(done),
    tags: new Set(tags.map((version) => `v${version}`)),
    lockOf: () => null,
    releaseRows: [],
    phases: []
  }
  return waveContext({ flow, facts, truth: flowTruth(flow, facts, []), tasks: TASKS, running: new Set(logged) })
}

const clone = (map) => JSON.parse(JSON.stringify(map))

describe('a map', () => {
  it('reads a map and refuses one of the wrong shape', () => {
    assert.deepEqual(parseMap(JSON.stringify(VALID), 9).problems, [])
    const bad = parseMap(JSON.stringify({ ...VALID, waves: 'yes', extra: 1, rows: [[]] }), 8).problems
    assert.equal(bad.length, 4)
    assert.match(bad.join('\n'), /keys it does not know: extra/)
    assert.match(bad.join('\n'), /flow 9, but it lies beside flow 8/)
    assert.match(parseMap('{', 9).problems[0], /not JSON/)
  })

  it('keeps the rule of a row when its units are independent', () => {
    assert.deepEqual(checkMap(VALID, context()), [])
  })

  it('refuses a row whose units need each other, or share an area', () => {
    const map = clone(VALID)
    map.rows = [['2b'], ['1.1', '1.2', '1.3'], ['2'], ['2.1', '2.2']]
    const problems = checkMap(map, context())
    assert.ok(problems.some((problem) => /1\.2 needs 1\.1 of the same row/.test(problem)))
    assert.ok(problems.some((problem) => /1\.1 and 1\.2 both change apps\/web/.test(problem)))
  })

  it('refuses a unit before what it needs, and a step needed but not held', () => {
    const map = clone(VALID)
    map.rows = [['2b'], ['1.1', '1.3'], ['2'], ['1.2'], ['2.1', '2.2']]
    assert.ok(checkMap(map, context()).some((problem) => /2 needs 1\.2, which comes later, in row 4/.test(problem)))
  })

  it('refuses a cut or a step that stops for the owner beside another unit', () => {
    const map = clone(VALID)
    map.rows = [['1.1', '1.3', '2b'], ['1.2'], ['2', '2.1'], ['2.2']]
    const problems = checkMap(map, context())
    assert.ok(problems.some((problem) => /2b stands alone .*stops for the owner/.test(problem)))
    assert.ok(problems.some((problem) => /2 stands alone .*a cut step/.test(problem)))
  })

  it('refuses a map that leaves out a step, holds a unit twice or names what the flow lacks', () => {
    const map = clone(VALID)
    map.rows = [['2b'], ['1.1', '1.3'], ['1.2', '9.9'], ['2'], ['2.1'], ['1.1']]
    const problems = checkMap(map, context())
    assert.ok(problems.some((problem) => /"9\.9" is neither a step/.test(problem)))
    assert.ok(problems.some((problem) => /1\.1 is already in row 2/.test(problem)))
    assert.ok(
      problems.some((problem) => /step 3 is not done, and the map holds neither it nor its ids 2\.2/.test(problem))
    )
  })

  it('refuses a step held whole and by its ids, and a shared row whose areas are not known', () => {
    const map = clone(VALID)
    map.rows = [['2b'], ['1', '1.3'], ['2'], ['2.1', '2.2']]
    map.areas = {}
    const problems = checkMap(map, context())
    assert.ok(problems.some((problem) => /holds step 1 and its id 1\.3 both/.test(problem)))
    assert.ok(problems.some((problem) => /the areas of 2\.2 are not known/.test(problem)))
  })

  it('takes the areas the map states over those of the files', () => {
    const map = clone(VALID)
    map.areas['2.1'] = ['packages/modules']
    assert.ok(checkMap(map, context()).some((problem) => /2\.1 and 2\.2 both change packages\/modules/.test(problem)))
  })

  it('does not hold a unit that is done to the order', () => {
    const map = clone(VALID)
    map.rows = [['2b'], ['1.2'], ['1.1', '1.3'], ['2'], ['2.1', '2.2']]
    const ctx = context({ done: ['1.1', '1.2'], marks: { 1: '🟡' } })
    assert.deepEqual(checkMap(map, ctx), [])
  })
})

describe('a proposed map', () => {
  it('keeps the rule of a row, keeps a running step whole, and puts back whole a step none of whose ids shares a row', () => {
    const ctx = context()
    const { map, alone } = proposeMap(ctx)
    assert.deepEqual(checkMap(map, ctx), [])
    assert.deepEqual(map.rows, [['1.1', '1.3'], ['1.2'], ['2'], ['2b'], ['3']])
    assert.deepEqual(alone, [])
    const running = context({ running: ['1.1'], marks: { 1: '🟡' } })
    const started = { ...context({ running: ['1.1'] }) }
    const byLog = waveContext({
      flow: started.flow,
      facts: started.facts,
      truth: started.truth,
      tasks: TASKS,
      entries: [{ kind: 'started', step: '1' }]
    })
    assert.deepEqual(proposeMap(byLog).map.rows[0], ['1'])
    assert.deepEqual(proposeMap(context({ running: ['1.1'] })).map.rows[0], ['1.1', '1.3'])
    const whole = proposeMap(running).map
    assert.deepEqual(whole.rows, [['1'], ['2'], ['2b'], ['3']])
    assert.deepEqual(checkMap(whole, running), [])
  })

  it('shares a row once the areas are stated, and leaves out what is done', () => {
    const ctx = context({ done: ['1.1', '1.2', '1.3'], marks: { 1: '✅' }, tags: ['1.0.0'] })
    const { map, alone } = proposeMap(ctx, { stated: { 2.2: ['packages/modules'], 9.9: ['x'] }, waves: 'on' })
    assert.deepEqual(map, {
      flow: 9,
      waves: 'on',
      rows: [['2b'], ['2.1', '2.2']],
      areas: { 2.2: ['packages/modules'] }
    })
    assert.deepEqual(alone, [])
    assert.deepEqual(checkMap(map, ctx), [])
  })
})

// A flow of three `tasks` steps over features of one app, for the wide rows of I-157
const WIDE_FLOW = `[← Flows](./README.md)

# Flow 8 — A wide flow

**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [\`flow-8-wide.log.md\`](./flow-8-wide.log.md)

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | \`1.1\`, \`1.2\`, \`1.3\` | — | — | 6 | — | Sonnet 5.5 | ⬜ |
| 2 | tasks | \`2.1\`, \`2.2\` | 1 | — | 4 | — | Sonnet 5.5 | ⬜ |
| 3 | tasks | \`3.1\` | 2 | — | 2 | — | Sonnet 5.5 | ⬜ |
`

const WIDE_TASKS = new Map([
  ['1.1', { needs: [], sp: 2, areas: ['web: landing'] }],
  ['1.2', { needs: [], sp: 2, areas: ['web: theme'] }],
  ['1.3', { needs: [], sp: 2, areas: ['web: footer'] }],
  ['2.1', { needs: ['1.1'], sp: 2, areas: ['api: sign-up'] }],
  ['2.2', { needs: [], sp: 2, areas: ['modules: notifications'] }],
  ['3.1', { needs: [], sp: 2, areas: ['modules: search'] }]
])

function wideContext({ statuses = {}, merged = [], branches = [], logged = [] } = {}) {
  const flow = parseFlow('flow-8-wide.md', WIDE_FLOW)
  const facts = {
    statuses: new Map([...WIDE_TASKS.keys()].map((id) => [id, statuses[id] ?? '⬜'])),
    titles: new Map(),
    merged: new Set(merged),
    tags: new Set(),
    lockOf: () => null,
    releaseRows: [],
    phases: []
  }
  return waveContext({
    flow,
    facts,
    truth: flowTruth(flow, facts, []),
    tasks: WIDE_TASKS,
    running: new Set(logged),
    branches
  })
}

describe('the areas of a path, by feature (I-157)', () => {
  it('names the feature under the source of an app or a package, past its layers', () => {
    assert.equal(areaOfPath('apps/web/src/components/landing'), 'web: landing')
    assert.equal(areaOfPath('apps/web/src/components/landing/hero.tsx'), 'web: landing')
    assert.equal(areaOfPath('apps/web/src/app/[locale]/(admin)/admin/users/page.tsx'), 'web: admin')
    assert.equal(areaOfPath('packages/modules/src/writing/domain/generated-text.ts'), 'modules: writing')
    assert.equal(areaOfPath('packages/bot/src/application/writing/write.ts'), 'bot: writing')
    assert.equal(areaOfPath('packages/contracts/src/bots/bot.ts'), 'contracts: bots')
    assert.equal(areaOfPath('apps/api/src/main.ts'), 'api')
    assert.equal(areaOfPath('tools/flow-waves/waves.mjs'), 'tooling: flow-waves')
  })

  it('never names the shared files, nor the tests that follow their feature', () => {
    for (const path of [
      'apps/web/src/messages/en.json',
      'apps/web/src/lib/api/schema.gen.d.ts',
      'packages/modules/prisma/migrations/20261231_x/migration.sql',
      'packages/modules/src/database/schema-version.ts',
      'apps/web/test/unit/a.test.ts',
      'apps/web/e2e/landing.spec.ts',
      'docs/development-plan/README.md'
    ])
      assert.equal(areaOfPath(path), null, path)
  })
})

describe('a proposed map with wide rows (I-157)', () => {
  it('shares a row among units of one app that change different features, and orders by a real prerequisite', () => {
    const ctx = wideContext()
    const { map } = proposeMap(ctx)
    assert.deepEqual(map.rows, [['1.1', '1.2', '1.3'], ['2.1', '2.2'], ['3.1']])
    assert.deepEqual(checkMap(map, ctx), [])
  })

  it('stops a row at the row limit', () => {
    const ctx = wideContext()
    const { map } = proposeMap(ctx, { rowLimit: 2 })
    assert.deepEqual(map.rows, [['1.1', '1.2'], ['1.3'], ['2.1', '2.2'], ['3.1']])
    assert.deepEqual(checkMap(map, ctx, { rowLimit: 2 }), [])
    assert.deepEqual(
      proposeMap(ctx, { rowLimit: 1 }).map.rows.map((row) => row.length),
      [1, 1, 1]
    )
  })

  it("reports a step Needs wider than its tasks' prerequisites, and not a real one", () => {
    const { wide } = proposeMap(wideContext())
    assert.deepEqual(
      wide.map((each) => [each.step, each.need]),
      [['3', '2']]
    )
    assert.match(wide[0].why, /step 3 needs step 2, but none of 3\.1 needs 2\.1, 2\.2/)
    assert.deepEqual(proposeMap(wideContext({ merged: ['2.1', '2.2'], statuses: { 2.1: '✅', 2.2: '✅' } })).wide, [])
  })

  it('does not report a Needs on a cut, nor a step whose ids lack a file', () => {
    assert.deepEqual(proposeMap(context()).wide, [])
  })
})

describe('the row limit of --check (I-157)', () => {
  const rows = (ids) => ({ flow: 8, waves: 'on', rows: ids, areas: {} })

  it('refuses a row over the limit that has no unit done', () => {
    const ctx = wideContext()
    assert.deepEqual(checkMap(rows([['1.1', '1.2', '1.3'], ['2.1', '2.2'], ['3.1']]), ctx, { rowLimit: 3 }), [])
    const problems = checkMap(rows([['1.1', '1.2', '1.3'], ['2.1', '2.2'], ['3.1']]), ctx, { rowLimit: 2 })
    assert.deepEqual(problems, ['row 1: it holds 3 units, over the row limit of 2 (waves.rowLimit)'])
  })

  it('does not hold a row with a unit done, and defaults to six', () => {
    const ctx = wideContext({ statuses: { 1.1: '✅' }, merged: ['1.1'] })
    assert.deepEqual(checkMap(rows([['1.1', '1.2', '1.3'], ['2.1', '2.2'], ['3.1']]), ctx, { rowLimit: 2 }), [])
    assert.deepEqual(checkMap(rows([['1.1', '1.2', '1.3'], ['2.1', '2.2'], ['3.1']]), wideContext()), [])
  })
})

describe('the units started (I-157)', () => {
  const stateOf = (ctx, id) =>
    waveStatus(proposeMap(ctx, { waves: 'on' }).map, ctx)
      .rows.flatMap((row) => row.units)
      .find((unit) => unit.id === id).state

  it('does not count a merged record that names an id as a start', () => {
    assert.equal(stateOf(wideContext({ merged: ['1.1'] }), '1.1'), 'ready')
  })

  it('counts a 🟡 mark, a branch of its own, and the log', () => {
    assert.equal(stateOf(wideContext({ statuses: { 1.1: '🟡' } }), '1.1'), 'running')
    assert.equal(stateOf(wideContext({ branches: ['origin/feature/1.1-landing'] }), '1.1'), 'running')
    assert.equal(stateOf(wideContext({ logged: ['1.1'] }), '1.1'), 'running')
  })

  it('finds the ids that a remote branch names whole', () => {
    const refs = ['origin/develop', 'origin/bugfix/I-157-waves', 'origin/feature/13.16-x', 'origin/feature/3.11-y']
    assert.deepEqual([...branchedIds(refs, ['I-157', 'I-15', '13.16', '3.1', '3.11', '1.3'])].sort(), [
      '13.16',
      '3.11',
      'I-157'
    ])
  })
})

describe('the current wave', () => {
  it('follows the repository: the first row with work left, and what can start in it', () => {
    let status = waveStatus(VALID, context())
    assert.equal(status.current.index, 1)
    assert.deepEqual(
      status.startNow.map((unit) => unit.id),
      ['1.1', '1.3']
    )
    assert.deepEqual(
      status.held.map((unit) => unit.id),
      ['2b']
    )
    status = waveStatus(VALID, context({ done: ['1.1'], running: ['1.3'], marks: { 1: '🟡' } }))
    assert.equal(status.current.index, 1)
    assert.deepEqual(
      status.running.map((unit) => unit.id),
      ['1.3']
    )
    assert.deepEqual(status.startNow, [])
    status = waveStatus(VALID, context({ done: ['1.1', '1.3'], marks: { 1: '🟡' } }))
    assert.equal(status.current.index, 2)
    assert.deepEqual(
      status.startNow.map((unit) => unit.id),
      ['1.2']
    )
    status = waveStatus(VALID, context({ done: ['1.1', '1.2', '1.3'], marks: { 1: '✅' }, tags: ['1.0.0'] }))
    assert.equal(status.current.index, 4)
    assert.deepEqual(
      status.startNow.map((unit) => unit.id),
      ['2.1', '2.2']
    )
  })

  it('keeps a unit that the log shows running out of "can start now", and says it runs', () => {
    const status = waveStatus(VALID, context({ logged: ['1.1'] }))
    assert.deepEqual(
      status.running.map((unit) => unit.id),
      ['1.1']
    )
    assert.deepEqual(
      status.startNow.map((unit) => unit.id),
      ['1.3']
    )
    const text = statusLines(status, { number: 9, steps: [] }).join('\n')
    assert.match(text, /Running now: 1\.1\./)
    assert.match(text, /Can start now: 1\.3\./)
  })

  it('lets a held unit hold up only what needs it, and finishes when every unit is done', () => {
    const all = ['1.1', '1.2', '1.3', '2.1', '2.2']
    let status = waveStatus(VALID, context({ done: all, marks: { 1: '✅', 3: '✅' }, tags: ['1.0.0'] }))
    assert.equal(status.current, null)
    assert.equal(status.finished, false)
    assert.match(statusLines(status, { number: 9 }).join('\n'), /what is left waits for the owner/)
    status = waveStatus(
      VALID,
      context({ done: [...all, 'I-7'], marks: { 1: '✅', '2b': '✅', 3: '✅' }, tags: ['1.0.0'] })
    )
    assert.equal(status.finished, true)
    status = waveStatus(VALID, context({ running: ['I-7'] }))
    assert.equal(status.rows[0].units[0].state, 'held')
    assert.equal(status.current.index, 1)
  })

  it('starts with a unit whose step stops for the owner once the owner has answered', () => {
    const map = { ...VALID, rows: [['2b'], ['1.1', '1.3'], ['1.2'], ['2'], ['2.1', '2.2']] }
    const ctx = context({ marks: { '2b': '⬜' } })
    const status = waveStatus(map, ctx)
    assert.equal(status.current.index, 0)
    assert.deepEqual(
      status.startNow.map((unit) => unit.id),
      ['2b']
    )
    assert.equal(waveStatus(map, context()).current.units.find((unit) => unit.id === '1.1').state, 'ready')
  })
})

describe('the switch', () => {
  it('goes from steps to waves where the steps left the flow, with nothing to convert', () => {
    const steps = withSwitch(VALID, 'off')
    const ctx = context({ done: ['1.1'], running: ['1.3'], marks: { 1: '🟡' } })
    const before = waveStatus(steps, ctx)
    assert.equal(before.nextStep, '1')
    assert.match(statusLines(before, { number: 9 })[1], /runs by steps: next step 1/)
    const waves = withSwitch(steps, 'on')
    assert.deepEqual(waves, VALID)
    const after = waveStatus(waves, ctx)
    assert.equal(after.current.index, 1)
    assert.deepEqual(
      after.current.units.map((unit) => [unit.id, unit.state]),
      [
        ['1.1', 'done'],
        ['1.3', 'running']
      ]
    )
  })

  it('goes from waves back to steps where the waves left the flow, its State column and its next step unchanged', () => {
    const ctx = context({ done: ['1.1', '1.3', '1.2'], marks: { 1: '🟡' }, tags: ['1.0.0'] })
    const waves = waveStatus(VALID, ctx)
    assert.equal(waves.current.index, 4)
    const steps = waveStatus(withSwitch(VALID, 'off'), ctx)
    assert.equal(steps.nextStep, '2b')
    assert.equal(ctx.truth.steps.find((step) => step.id === '1').state, '✅')
    assert.equal(ctx.truth.steps.find((step) => step.id === '2').state, '✅')
    assert.deepEqual(withSwitch(withSwitch(VALID, 'off'), 'on'), VALID)
    assert.throws(() => withSwitch(VALID, 'maybe'), /"on" or "off"/)
  })
})

describe('the units that the log shows running', () => {
  const entry = (time, what, unit) => `### 2026-12-22 ${time} — ${what}\n- **Unit:** ${unit}\n- **Worker:** w\n\n`
  const log = (...entries) => `# Log\n\n## Entries\n\n${entries.join('')}`

  it('lists the units of a "step started" entry that no "step ended" entry of the same unit follows', () => {
    const text = log(
      entry('10:00', 'step 5 started', '14.1'),
      entry('10:00', 'step 5 started', 'I-122'),
      entry('10:00', 'step 5 started', 'I-123'),
      entry('11:00', 'step 5 ended: partial', 'I-122')
    )
    assert.deepEqual([...runningUnits(text)].sort(), ['14.1', 'I-123'])
  })

  it('counts a unit that started again after its end, and takes the step for an entry without a unit', () => {
    const text = log(
      entry('10:00', 'step 4h started', '4h'),
      entry('11:00', 'step 4h ended: done', '4h'),
      entry('12:00', 'step 4h started', '4h'),
      '### 2026-12-22 13:00 — step 4j started\n- **Worker:** w\n\n',
      '### 2026-12-22 14:00 — decision D0: nothing\n- **Unit:** 9\n'
    )
    assert.deepEqual([...runningUnits(text)].sort(), ['4h', '4j'])
    assert.deepEqual([...runningUnits('')], [])
  })
})

describe('the gate of a wave', () => {
  const estimate = (weekly) => ({ known: true, unit: 'percent', fiveHour: weekly * 4, weekly })

  it('sums the estimates and says how many units fit now', () => {
    const entries = [
      { id: 'a', estimate: estimate(1) },
      { id: 'b', estimate: estimate(2) },
      { id: 'c', estimate: estimate(3) }
    ]
    const gate = (sum) => ({ decision: sum.weekly <= 3 ? 'go' : 'wait', reasons: [] })
    const result = waveGate(entries, gate)
    assert.equal(result.sum.weekly, 6)
    assert.equal(result.whole.decision, 'wait')
    assert.equal(result.fit, 2)
    assert.equal(sumEstimates([estimate(1), { known: false, why: 'no SP' }]).known, false)
  })

  describe('against the usage given by the flags', () => {
    const entries = [
      { id: 'a', sp: 2, estimate: estimate(2) },
      { id: 'b', sp: 2, estimate: estimate(2) }
    ]
    const settings = { stopAt: { fiveHour: 85, weekly: 90 } }
    const gate = (flags) => gateReport({ entries, flags: { at: '2026-12-22T12:00:00Z', ...flags }, settings })
    const headline = (report) => report.lines.find((line) => line.startsWith('Gate:'))

    it("goes with the orchestrator's readings (5-hour 15%, weekly 78%)", () => {
      const report = gate({ 'five-hour': '15@2026-12-22T18:30:00Z', weekly: '78@2026-12-27T21:00:00Z' })
      assert.match(headline(report), /^Gate: GO/)
      assert.ok(
        report.lines.includes(
          'Usage read: 5-hour 15% (resets 2026-12-22T18:30:00Z) · weekly 78% (resets 2026-12-27T21:00:00Z).'
        )
      )
      assert.match(report.lines.at(-1), /^Fit now: 2 of 2 \(a, b\)/)
      assert.equal(report.code, 0)
    })

    it('waits when a window passes its threshold and resets soon, and stops when it resets late', () => {
      const waits = gate({ 'five-hour': '15@2026-12-22T18:30:00Z', weekly: '87@2026-12-22T14:00:00Z' })
      assert.match(headline(waits), /^Gate: WAIT until 2026-12-22T14:00:00Z/)
      const stops = gate({ 'five-hour': '15@2026-12-22T18:30:00Z', weekly: '87@2026-12-27T21:00:00Z' })
      assert.match(headline(stops), /^Gate: STOP/)
      assert.match(stops.lines.at(-1), /^Fit now: 1 of 2 \(a\)/)
    })

    it("asks only when no window is given, and gates by the one given plus the other's absence", () => {
      assert.match(headline(gate({})), /^Gate: ASK/)
      assert.match(headline(gate({ 'five-hour': '15@2026-12-22T18:30:00Z' })), /^Gate: ASK/)
      assert.match(headline(gate({ weekly: '95@2026-12-27T21:00:00Z' })), /^Gate: STOP/)
    })

    it('prints the error of a window that does not parse, and gates nothing', () => {
      const report = gate({ 'five-hour': 'soon', weekly: '120@2026-12-27T21:00:00Z' })
      assert.equal(report.code, 2)
      assert.deepEqual(report.lines, [
        '--five-hour: "soon" is not <percent>[@<reset time>]',
        '--weekly: "120@2026-12-27T21:00:00Z": a window is at most 100%'
      ])
    })

    it('says so when no unit can start', () => {
      const report = gateReport({ entries: [], flags: { weekly: '70' }, settings })
      assert.deepEqual(report, { lines: ['No unit of the current wave can start now.'], code: 0 })
    })
  })

  it("takes a unit's SP from its file, else its share of its step", () => {
    const ctx = context()
    assert.equal(unitSp(resolveUnit('1.1', ctx), ctx), 3)
    assert.equal(unitSp(resolveUnit('2.2', ctx), ctx), 2)
    assert.equal(unitSp(resolveUnit('2', ctx), ctx), 1)
  })
})

describe('the files', () => {
  it('reads the needs, the size and the areas of a task file', () => {
    const text =
      '# 3.1 — x\n\n**Status:** ⬜ · **Size:** 3 SP · **Needs:** 2.1, I-4\n\nIt changes `apps/web/src/app/page.tsx`, `packages/modules/src/store/migrations/0042.sql` and `docs/product/website.md`.\n'
    assert.deepEqual(readTaskFile(text), {
      needs: ['2.1', 'I-4'],
      sp: 3,
      areas: ['web: app', 'docs/product/website.md']
    })
    assert.equal(areaOfPath('deploy/service/compose.yaml'), 'deploy')
    assert.equal(areaOfPath('docs/engineering/stack.md'), null)
  })

  it('parses the words and flags of the command line', () => {
    assert.deepEqual(parseArgs(['6', '--switch', 'on']), { words: ['6'], flags: { switch: 'on' } })
    assert.deepEqual(parseArgs(['6', '--plan', '--write']), { words: ['6'], flags: { plan: true, write: true } })
    assert.deepEqual(parseArgs(['6', '--gate', '--weekly', '70@2026-12-27T21:00:00Z']), {
      words: ['6'],
      flags: { gate: true, weekly: '70@2026-12-27T21:00:00Z' }
    })
    assert.deepEqual(parseArgs(['6', '--gate', '--plan', 'pro', '--weekly', '70']), {
      words: ['6'],
      flags: { gate: true, plan: 'pro', weekly: '70' }
    })
    assert.deepEqual(parseArgs(['6', '--plan', 'pro', '--gate']), { words: ['6'], flags: { plan: 'pro', gate: true } })
  })

  it('keeps every wave map of the plan in its shape', () => {
    const dir = join(import.meta.dirname, '..', '..', 'docs', 'development-plan', 'flows')
    const maps = readdirSync(dir).filter((name) => name.endsWith('.waves.json'))
    for (const name of maps) {
      const number = Number(name.match(/^flow-(\d+)-/)[1])
      assert.deepEqual(parseMap(readFileSync(join(dir, name), 'utf8'), number).problems, [], name)
    }
  })
})

describe('the default mode of the project (I-158)', () => {
  let dir
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'flow-waves-default-'))
  })
  after(() => rmSync(dir, { recursive: true, force: true }))

  it('sets the default in harness-custom.json and says what "Run flow N" does', async () => {
    const result = await run(['--default', 'on'], dir)
    assert.equal(result.code, 0)
    assert.match(result.lines[0], /waves on\. "Run flow N" runs by waves/)
    assert.deepEqual(readCustom(dir), { waves: { default: 'on', rowLimit: 6 } })
    assert.match((await run(['--default', 'off'], dir)).lines[0], /waves off\. "Run flow N" runs by steps/)
    assert.equal(readCustom(dir).waves.default, 'off')
  })

  it('keeps the file\'s "about" line and the row limit when it sets the default', async () => {
    writeFileSync(join(dir, 'harness-custom.json'), '{"about":"x","waves":{"default":"off","rowLimit":4}}')
    await run(['--default', 'on'], dir)
    assert.deepEqual(readCustom(dir), { about: 'x', waves: { default: 'on', rowLimit: 4 } })
  })

  it('refuses a default that is not on or off, and a flow with it', async () => {
    assert.equal((await run(['--default', 'maybe'], dir)).code, 2)
    assert.equal((await run(['--default'], dir)).code, 2)
    assert.equal((await run(['6', '--default', 'on'], dir)).code, 2)
  })

  it("names the mode a flow runs in and the project's default", () => {
    const custom = { waves: { default: 'off', rowLimit: 6 } }
    assert.deepEqual(modeLines(6, 'on', custom), [
      'Flow 6 runs by waves (its map is on).',
      'The project\'s default for "Run flow N": by steps (waves.default of harness-custom.json); a row holds up to 6 units (waves.rowLimit).'
    ])
    assert.match(modeLines(6, 'off', custom)[0], /^Flow 6 runs by steps \(its map is off\)\.$/)
    assert.match(modeLines(2, null, custom)[0], /^Flow 2 has no wave map: it runs by steps\.$/)
    assert.match(modeLines(2, null, { waves: { default: 'on', rowLimit: 5 } })[1], /by waves .* up to 5 units/)
  })
})
