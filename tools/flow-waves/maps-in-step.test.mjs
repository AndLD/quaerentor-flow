// The tests of the project check "wave maps in step with their flows" (I-158), over a scratch plan of one flow with two issues: it refuses a flow whose map
// misses a new id, naming the flow, the id and the fix, and passes when the map holds it, when the map is off, and over the repository's own flows.
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { run } from './cli.mjs'
import { STEP_NAME, checkMapsInStep } from './maps-in-step.mjs'

const repo = join(import.meta.dirname, '..', '..')
const PLAN = 'docs/development-plan'
const FLOW = `${PLAN}/flows/flow-9-test.md`
const MAP = `${PLAN}/flows/flow-9-test.waves.json`

const flowText = (ids) => `[← Flows](./README.md)

# Flow 9 — A test flow

**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [\`flow-9-test.log.md\`](./flow-9-test.log.md)

## Steps

| # | Kind | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | ${ids.map((id) => `\`${id}\``).join(', ')} | — | — | 2 | — | Sonnet 5.5 | ⬜ |
`
const issueText = (id) =>
  `[← Issue queue](./README.md)\n\n# ${id} — An issue\n\n**Status:** ⬜ · **Agent:** C1 · **Size:** 1 SP · **Area:** Unclassified · **Reported:** —\n\nIt changes \`apps/web/src/app/page.tsx\`.\n`
const indexText = (ids) =>
  `[← Development plan](../README.md)\n\n# Issue queue\n\n| ID | Title | Area | Agent | SP | Status | Reported |\n| -- | ----- | ---- | ----- | -- | ------ | -------- |\n${ids.map((id) => `| [${id}](./${id}.md) | An issue | Unclassified | C1 | 1 | ⬜ | — |`).join('\n')}\n`
const mapText = (ids, waves = 'on') =>
  JSON.stringify({
    flow: 9,
    waves,
    rows: [ids],
    areas: Object.fromEntries(ids.map((id, index) => [id, [`area-${index}`]]))
  })

let root
const path = (file) => join(root, file)
const plan = (flowIds, mapIds, waves) => {
  for (const id of ['I-1', 'I-2', 'I-3']) writeFileSync(path(`${PLAN}/issues/${id}.md`), issueText(id))
  writeFileSync(path(`${PLAN}/issues/README.md`), indexText(['I-1', 'I-2', 'I-3']))
  writeFileSync(path(`${PLAN}/flows/README.md`), '# Flows\n')
  writeFileSync(path(FLOW), flowText(flowIds))
  writeFileSync(path(MAP), mapText(mapIds, waves))
}

before(() => {
  root = mkdtempSync(join(tmpdir(), 'maps-in-step-'))
  cpSync(join(repo, 'harness-profile.json'), path('harness-profile.json'))
  for (const dir of ['flows', 'issues', 'phases']) mkdirSync(path(`${PLAN}/${dir}`), { recursive: true })
})
after(() => rmSync(root, { recursive: true, force: true }))
beforeEach(() => plan(['I-1', 'I-2'], ['I-1', 'I-2']))

describe('the wave maps in step with their flows', () => {
  it('passes when the map holds every id of its flow, and says which flows it held', () => {
    assert.deepEqual(checkMapsInStep(root), { checked: [9], lines: [] })
  })

  it('refuses a flow that gained an id its map does not hold, naming the flow, the id and the fix', () => {
    plan(['I-1', 'I-2', 'I-3'], ['I-1', 'I-2'])
    const { lines } = checkMapsInStep(root)
    const text = lines.join('\n')
    assert.match(lines[0], new RegExp(`^${STEP_NAME}: flow 9 \\(.*flow-9-test\\.waves\\.json\\) is out of step`))
    assert.match(text, /neither it nor its ids I-3/)
    assert.match(text, /fix: put each missing id into a row of the map/)
    assert.match(text, /flow-waves -- 9 --check/)
    assert.match(text, /flow-waves -- 9 --switch off/)
  })

  it('passes when the map holds the new id', () => {
    plan(['I-1', 'I-2', 'I-3'], ['I-1', 'I-2', 'I-3'])
    assert.deepEqual(checkMapsInStep(root).lines, [])
  })

  it('refuses a map that holds an id the flow no longer has', () => {
    plan(['I-1'], ['I-1', 'I-2'])
    assert.match(
      checkMapsInStep(root).lines.join('\n'),
      /"I-2" is neither a step of flow 9 nor an id of one of its steps/
    )
  })

  it('does not hold a map that is off, nor a flow without a map', () => {
    plan(['I-1', 'I-2', 'I-3'], ['I-1', 'I-2'], 'off')
    assert.deepEqual(checkMapsInStep(root), { checked: [], lines: [] })
    rmSync(path(MAP))
    assert.deepEqual(checkMapsInStep(root), { checked: [], lines: [] })
  })

  it('refuses a map file that is not a map, naming the flow', () => {
    writeFileSync(path(MAP), '{"flow":9}')
    const text = checkMapsInStep(root).lines.join('\n')
    assert.match(text, /flow 9 \(.*waves\.json\) is not a map/)
    assert.match(text, /"waves" is undefined, not "on" or "off"/)
  })

  it('shows the mode of the flow in its status, with the default of the project', async () => {
    const lines = (await run(['9'], root)).lines
    assert.ok(lines.includes('Flow 9 runs by waves (its map is on).'))
    assert.ok(lines.some((line) => line.startsWith('The project\'s default for "Run flow N": by steps')))
    writeFileSync(path(MAP), mapText(['I-1', 'I-2'], 'off'))
    assert.ok((await run(['9'], root)).lines.includes('Flow 9 runs by steps (its map is off).'))
    rmSync(path(MAP))
    assert.match((await run(['9'], root)).lines.join('\n'), /Flow 9 has no wave map.*\n.*The project's default/)
  })

  it('passes over the flows of this repository', () => {
    assert.deepEqual(checkMapsInStep(repo).lines, [])
    assert.ok(readFileSync(join(repo, 'harness-profile.json'), 'utf8').includes('maps-in-step.mjs'))
  })
})
