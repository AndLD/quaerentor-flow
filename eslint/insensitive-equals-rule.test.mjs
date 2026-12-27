// The rule against a whole value compared as a pattern, on fixtures, with the parser the project lints with.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ESLint, Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import { insensitiveEqualsRule } from './insensitive-equals-rule.mjs'

const linter = new Linter({ cwd: '/repository' })
const config = {
  files: ['**/*.ts'],
  languageOptions: { parser: tseslint.parser },
  plugins: { local: { rules: { 'no-insensitive-equals': insensitiveEqualsRule } } },
  rules: { 'local/no-insensitive-equals': 'error' }
}
const problems = (code) =>
  linter.verify(code, config, { filename: '/repository/store.ts' }).map((message) => message.messageId)

describe('a whole value compared whatever its case', () => {
  for (const code of [
    "const where = { email: { equals: email, mode: 'insensitive' } }",
    "const where = { email: { mode: 'insensitive', equals: email } }",
    "const where = { email: { equals: email, mode: 'insensitive' as const } }",
    "const where = { email: { 'equals': email, 'mode': 'insensitive' } }",
    "const where = { email: { in: emails, mode: 'insensitive' } }",
    'const where = { email: { equals: email, mode: Prisma.QueryMode.insensitive } }',
    'const where = { email: { equals: email, mode } }'
  ]) {
    it(`is refused: ${code}`, () => {
      assert.deepEqual(problems(code), ['pattern'])
    })
  }

  for (const code of [
    'const where = { email: { equals: email } }',
    "const where = { name: { contains: text, mode: 'insensitive' } }",
    "const where = { email: { equals: email, mode: 'default' } }"
  ]) {
    it(`leaves alone: ${code}`, () => {
      assert.deepEqual(problems(code), [])
    })
  }

  for (const file of ['packages/modules/src/accounts/infrastructure/store.ts', 'apps/api/src/store.ts']) {
    it(`is held in ${file.split('/src')[0]}`, async () => {
      const { rules } = await new ESLint().calculateConfigForFile(file)
      assert.equal(rules['local/no-insensitive-equals'][0], 2)
    })
  }
})
