// The tests of the project check "wave maps in step with their flows" (I-158): it refuses a flow whose map misses a new id, naming the flow, the id and
// the fix, and passes when the map holds it, when the map is off, and over the repository's own flows. Run over a scratch copy of the plan.
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { STEP_NAME, checkMapsInStep } from './maps-in-step.mjs'

const repo = join(import.meta.dirname, '..', '..')
const FLOW = 'docs/development-plan/flows/flow-6-service-opened-to-everyone.md'
const MAP = 'docs/development-plan/flows/flow-6-service-opened-to-everyone.waves.json'
let root
const path = (file) => join(root, file)
const edit = (file, change) => writeFileSync(path(file), change(readFileSync(path(file), 'utf8')))
const addToMap = (id) =>
  edit(MAP, (text) => {
    const map = JSON.parse(text)
    map.rows.push([id])
    return JSON.stringify(map)
  })

before(() => {
  root = mkdtempSync(join(tmpdir(), 'maps-in-step-'))
  cpSync(join(repo, 'harness-profile.json'), path('harness-profile.json'))
  cpSync(join(repo, 'docs', 'development-plan'), path('docs/development-plan'), { recursive: true })
})
after(() => rmSync(root, { recursive: true, force: true }))
beforeEach(() => {
  cpSync(join(repo, FLOW), path(FLOW))
  cpSync(join(repo, MAP), path(MAP))
})

describe('the wave maps in step with their flows', () => {
  it('passes over the flows of the plan, holding the flows whose map is on', () => {
    const { checked, lines } = checkMapsInStep(root)
    assert.deepEqual(lines, [])
    assert.deepEqual(checked, [6])
  })

  it('refuses a flow that gained an id its map does not hold, naming the flow, the id and the fix', () => {
    edit(FLOW, (text) => text.replace('`I-158` |', '`I-158`, `I-999` |'))
    const { lines } = checkMapsInStep(root)
    const text = lines.join('\n')
    assert.match(lines[0], new RegExp(`^${STEP_NAME}: flow 6 \\(.*waves\\.json\\) is out of step`))
    assert.match(text, /neither it nor its ids I-999/)
    assert.match(text, /fix: put each missing id into a row of the map/)
    assert.match(text, /flow-waves -- 6 --check/)
    assert.match(text, /flow-waves -- 6 --switch off/)
  })

  it('passes when the map holds the new id', () => {
    edit(FLOW, (text) => text.replace('`I-158` |', '`I-158`, `I-999` |'))
    addToMap('I-999')
    assert.deepEqual(checkMapsInStep(root).lines, [])
  })

  it('refuses a map that holds an id the flow no longer has', () => {
    addToMap('I-998')
    assert.match(checkMapsInStep(root).lines.join('\n'), /"I-998" is neither a step of flow 6/)
  })

  it('does not hold a map that is off', () => {
    edit(FLOW, (text) => text.replace('`I-158` |', '`I-158`, `I-999` |'))
    edit(MAP, (text) => text.replace('"waves":"on"', '"waves":"off"').replace('"waves": "on"', '"waves": "off"'))
    const { checked, lines } = checkMapsInStep(root)
    assert.deepEqual(lines, [])
    assert.deepEqual(checked, [])
  })

  it('refuses a map file that is not a map, naming the flow', () => {
    writeFileSync(path(MAP), '{"flow":6}')
    const text = checkMapsInStep(root).lines.join('\n')
    assert.match(text, /flow 6 \(.*waves\.json\) is not a map/)
    assert.match(text, /"waves" is undefined, not "on" or "off"/)
  })
})
