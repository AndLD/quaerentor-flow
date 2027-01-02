// The rule of the outside SDKs on fixtures, with the parser the project lints with.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { outsideSdkRule } from './outside-sdk-rule.mjs'

const linter = new Linter({ cwd: '/repository' })
const config = {
  files: ['**/*.ts'],
  languageOptions: { parser: tseslint.parser },
  plugins: { local: { rules: { 'outside-sdk': outsideSdkRule } } },
  rules: { 'local/outside-sdk': 'error' }
}
const problems = (code, file) =>
  linter.verify(code, config, { filename: `/repository/${file}` }).map((message) => message.messageId)

const domain = 'packages/modules/src/runs/domain/run.ts'

describe('the outside SDKs', () => {
  for (const code of [
    "import { Queue } from 'bullmq'",
    "import type { Queue } from 'bullmq'",
    "export { Queue } from 'bullmq'",
    "export * from 'bullmq'",
    "const queue = await import('bullmq')",
    "type Queue = import('bullmq').Queue",
    "import queue = require('bullmq')",
    "const queue = require('bullmq')",
    "import { PrismaClient } from '../../generated/prisma/client.js'",
    "import { pino } from 'pino'"
  ]) {
    it(`are refused in a module's domain: ${code}`, () => {
      assert.deepEqual(problems(code, domain), ['outside'])
    })
  }

  it('are allowed in their adapter, and only there', () => {
    assert.deepEqual(problems("import 'bullmq'", 'packages/modules/src/queue/adapter.ts'), [])
    assert.deepEqual(problems("import '@google/genai'", 'packages/modules/src/writing/infrastructure/model.ts'), [])
    assert.deepEqual(problems("import '@google/genai'", 'packages/modules/src/search/infrastructure/model.ts'), [
      'outside'
    ])
    assert.deepEqual(problems("import 'grammy'", 'apps/api/src/main.ts'), ['outside'])
    // Sentry's SDKs: the module of the API's and the runner's adapter, and the website's own folder
    assert.deepEqual(problems("import '@sentry/node'", 'packages/modules/src/errors/sentry-error-reporter.ts'), [])
    assert.deepEqual(problems("import '@sentry/browser'", 'apps/web/src/lib/errors/browser-reporter.ts'), [])
    assert.deepEqual(problems("import '@sentry/node'", 'apps/web/src/lib/site/search.ts'), ['outside'])
    assert.deepEqual(problems("import '@sentry/node'", 'apps/api/src/main.ts'), ['outside'])
  })

  it('that no port names are refused everywhere', () => {
    assert.deepEqual(problems("import 'openai'", 'packages/modules/src/writing/infrastructure/model.ts'), ['unlisted'])
  })

  it('leave the other imports alone', () => {
    assert.deepEqual(
      problems("import { z } from 'zod'\nimport { run } from './run.js'\nexport const a = 1", domain),
      []
    )
  })
})
