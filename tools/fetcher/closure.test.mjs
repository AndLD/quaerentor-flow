// A fetching server (record 0015, 28.4) has no store, no queue and no key of the secrets, only its own secret. The rule of the boundaries refuses a direct import of
// any of them; this test follows every import that the process loads, from the entry of its server, and finds none of them beyond the first step either.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'node:test'

const root = new URL('../..', import.meta.url).pathname
const ENTRIES = ['packages/modules/src/fetcher/index.ts', 'packages/modules/src/logging/index.ts']
const FORBIDDEN =
  /^packages\/modules\/src\/(generated|database|queue|secrets|secret-rotation)\/|node_modules\/(bullmq|ioredis|pg|@prisma|@aws-sdk)\//

function closureOf(entries) {
  const report = JSON.parse(
    execFileSync(
      'npx',
      [
        'depcruise',
        'packages/modules/src/fetcher',
        'packages/modules/src/logging',
        'packages/modules/src/search',
        'packages/kernel/src',
        '--config',
        'dependency-cruiser.service.cjs',
        '--output-type',
        'json'
      ],
      { cwd: root, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }
    ).toString()
  )
  const edges = new Map(
    report.modules.map((module) => [module.source, module.dependencies.map((dependency) => dependency.resolved)])
  )
  const seen = new Set()
  const queue = [...entries]
  while (queue.length > 0) {
    const source = queue.pop()
    if (seen.has(source)) continue
    seen.add(source)
    queue.push(...(edges.get(source) ?? []))
  }
  return seen
}

describe('what the process of a fetching server loads', () => {
  it('reaches no store, no queue, no key of the secrets and no client of a cloud, whatever it imports in turn', () => {
    const closure = closureOf(ENTRIES)

    assert.ok(
      closure.has('packages/modules/src/search/infrastructure/outside/fetcher-server.ts'),
      'the server is in what is loaded'
    )
    assert.deepEqual(
      [...closure].filter((source) => FORBIDDEN.test(source)),
      []
    )
  })
})
