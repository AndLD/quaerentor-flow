// The push gate runs `check:boundaries` for the changes that CI's `static checks` job holds to it (I-123): the plan of the framework's gate over
// this repository's own profile file, so that a pull request that passed the push gate does not fail the boundaries in CI.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { planPush } from '../../harness/tools/lib/gate.mjs'
import { loadProfile } from '../../harness/tools/lib/profile.mjs'

const root = new URL('../..', import.meta.url).pathname
const profile = loadProfile(root)
const plan = (...files) => planPush(files, { profile, exists: () => true })
const boundaries = (...files) =>
  plan(...files).steps.filter((step) => step.command === 'npm' && step.args.join(' ') === 'run check:boundaries')

describe('the boundaries step of the push gate', () => {
  for (const file of [
    'apps/api/src/main.ts',
    'apps/web/src/app/page.tsx',
    'apps/runner/src/index.ts',
    'packages/kernel/src/index.ts',
    'packages/contracts/src/index.ts',
    'packages/modules/src/accounts/application/sign-up-gate.ts',
    'dependency-cruiser.service.cjs',
    'package.json'
  ]) {
    it(`runs for a change of ${file}`, () => {
      assert.equal(boundaries(file).length, 1)
    })
  }

  for (const file of ['README.md', 'docs/profile.md', 'deploy/service/compose.yml', 'packages/bot/src/index.ts']) {
    it(`does not run for a change of ${file}`, () => {
      assert.equal(boundaries(file).length, 0)
    })
  }

  it('runs once for a push that changes several workspaces', () => {
    assert.equal(boundaries('apps/api/src/main.ts', 'packages/modules/src/index.ts').length, 1)
  })
})
