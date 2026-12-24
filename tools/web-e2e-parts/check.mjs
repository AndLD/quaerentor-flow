// The parts of the web's end-to-end specs, checked against the whole (I-192): `node tools/web-e2e-parts/check.mjs`, from the repository root.
// Lists the tests of `playwright test` once whole and once for each part of apps/web/e2e/parts.json, and fails when a test is left out of every
// part or is in two, when parts.json names a spec that is not there, or when the workflow has a job that `verify` does not wait for.
// Listing starts no browser and no server.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { problemsOfNames, problemsOfParts, problemsOfWorkflow, testsOf } from './parts.mjs'

const web = 'apps/web'
const partsFile = JSON.parse(readFileSync(`${web}/e2e/parts.json`, 'utf8'))

function listed(part) {
  const env = { ...process.env, CI: '1' }
  if (part === undefined) delete env.E2E_PART
  else env.E2E_PART = part
  const run = spawnSync('npx', ['playwright', 'test', '--list', '--reporter=json'], {
    cwd: web,
    env,
    encoding: 'utf8',
    maxBuffer: 1 << 28
  })
  if (run.status !== 0)
    throw new Error(`playwright test --list (${part ?? 'the whole'}) failed:\n${run.stderr.slice(-2000)}`)
  const listing = JSON.parse(run.stdout)
  if ((listing.errors ?? []).length > 0)
    throw new Error(
      `playwright test --list (${part ?? 'the whole'}) reported errors: ${JSON.stringify(listing.errors).slice(0, 2000)}`
    )
  return testsOf(listing)
}

const specs = new Set(readdirSync(`${web}/e2e`).filter((name) => name.endsWith('.spec.ts')))
const whole = listed(undefined)
const parts = partsFile.parts.map((part) => ({ part, tests: listed(part) }))
const problems = [
  ...problemsOfNames(partsFile, specs),
  ...problemsOfParts(
    whole,
    parts.map(({ tests }) => tests)
  ),
  ...problemsOfWorkflow(readFileSync('.github/workflows/ci.yml', 'utf8'))
]
for (const { part, tests } of parts) {
  if (tests.length === 0) problems.push(`the part ${part} has no test`)
  process.stdout.write(`${part.padEnd(12)} ${String(tests.length).padStart(4)} tests\n`)
}
process.stdout.write(`${'the whole'.padEnd(12)} ${String(whole.length).padStart(4)} tests\n`)
if (problems.length > 0) {
  process.stderr.write(`${problems.join('\n')}\n`)
  process.exit(1)
}
process.stdout.write('every test is in one part, and verify waits for every job\n')
