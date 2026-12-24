import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { jobsOf, problemsOfNames, problemsOfParts, problemsOfWorkflow, testsOf } from './parts.mjs'

const listing = {
  suites: [
    {
      title: 'a.spec.ts',
      file: 'a.spec.ts',
      specs: [{ title: 'one', file: 'a.spec.ts', tests: [{ projectName: 'desktop' }, { projectName: 'phone' }] }],
      suites: [
        {
          title: 'group',
          file: 'a.spec.ts',
          specs: [{ title: 'two', file: 'a.spec.ts', tests: [{ projectName: 'desktop' }] }]
        }
      ]
    }
  ]
}

test('the tests of a listing are named by project, file, groups and title', () => {
  assert.deepEqual(testsOf(listing), [
    'desktop › a.spec.ts › one',
    'phone › a.spec.ts › one',
    'desktop › a.spec.ts › group › two'
  ])
})

test('parts that hold every test once have no problem', () => {
  const whole = testsOf(listing)
  assert.deepEqual(problemsOfParts(whole, [whole.slice(0, 1), whole.slice(1)]), [])
})

test('a test left out of every part, run twice or unknown to the whole is a problem', () => {
  const whole = testsOf(listing)
  assert.match(
    problemsOfParts(whole, [whole.slice(0, 2)]).join(),
    /left out of every part: desktop › a.spec.ts › group › two/
  )
  assert.match(
    problemsOfParts(whole, [whole, whole.slice(0, 1)]).join(),
    /run 2 times in the parts, 1 in the whole: desktop › a.spec.ts › one/
  )
  assert.match(
    problemsOfParts(whole, [[...whole, 'desktop › b.spec.ts › new']]).join(),
    /in a part and not in the whole: desktop › b.spec.ts › new/
  )
})

test('the same title twice in one project must be run twice', () => {
  assert.deepEqual(problemsOfParts(['x', 'x'], [['x'], ['x']]), [])
  assert.equal(problemsOfParts(['x', 'x'], [['x']]).length, 1)
})

const partsFile = { parts: ['ordinary-1', 'ordinary-2', 'alone'], specs: { 'ordinary-1': ['a.spec.ts'] } }

test('parts.json names specs that exist, each once, and its last ordinary part lists none', () => {
  assert.deepEqual(problemsOfNames(partsFile, new Set(['a.spec.ts', 'b.spec.ts'])), [])
  assert.match(
    problemsOfNames(partsFile, new Set(['b.spec.ts'])).join(),
    /ordinary-1 lists a.spec.ts, which is no spec of the folder/
  )
  const twice = { ...partsFile, specs: { 'ordinary-1': ['a.spec.ts'], alone: ['a.spec.ts'] } }
  assert.match(problemsOfNames(twice, new Set(['a.spec.ts'])).join(), /a.spec.ts is listed in ordinary-1 and in alone/)
  const last = { ...partsFile, specs: { 'ordinary-2': ['a.spec.ts'] } }
  assert.match(
    problemsOfNames(last, new Set(['a.spec.ts'])).join(),
    /ordinary-2 takes the specs that no other part lists/
  )
  assert.match(
    problemsOfNames({ ...partsFile, parts: ['ordinary-1', 'ordinary-2'] }, new Set()).join(),
    /the last part of parts.json is `alone`/
  )
})

const workflow = (needs) => `name: CI
jobs:
  changes:
    runs-on: ubuntu-latest
  static:
    needs: changes
  verify:
    needs: [${needs}]
    if: always()
`

test('every job but verify is in the needs of verify', () => {
  assert.deepEqual(jobsOf(workflow('changes, static')), {
    ids: ['changes', 'static', 'verify'],
    verifyNeeds: ['changes', 'static']
  })
  assert.deepEqual(problemsOfWorkflow(workflow('changes, static')), [])
  assert.deepEqual(problemsOfWorkflow(workflow('changes')), ['the job static is not in the needs of verify'])
  assert.deepEqual(problemsOfWorkflow(workflow('changes, static, ghost')), ['verify needs ghost, which is no job'])
  assert.deepEqual(problemsOfWorkflow('jobs:\n  verify:\n    if: always()\n'), ['the job `verify` has no `needs` list'])
})

test('the workflow of this repository holds it', () => {
  assert.deepEqual(
    problemsOfWorkflow(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')),
    []
  )
})
