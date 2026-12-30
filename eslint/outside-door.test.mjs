// The rule that no request reads from outside around the door, on fixtures, and the catalog of what goes around on purpose, against the repository.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import globals from 'globals'
import { AROUND_THE_DOOR } from './outside-door.mjs'
import { readsThroughTheDoorRule } from './outside-door-rule.mjs'

const linter = new Linter({ cwd: '/repository' })
const config = {
  files: ['**/*.ts'],
  languageOptions: { parser: tseslint.parser, globals: globals.node },
  plugins: { local: { rules: { door: readsThroughTheDoorRule } } },
  rules: { 'local/door': 'error' }
}
const problems = (code, file = 'packages/modules/src/feeds/infrastructure/reader.ts') =>
  linter.verify(code, config, { filename: `/repository/${file}` }).map((message) => message.messageId)

describe('a request written around the door', () => {
  for (const [code, expected] of [
    ["const answer = await fetch('https://example.com/feed')", 'fetch'],
    ['const send = (url: string, init: RequestInit) => fetch(url, init)', 'fetch'],
    ['const send: typeof fetch = fetch', 'fetch'],
    ['const answer = await globalThis.fetch(address)', 'fetch'],
    ["import { request } from 'node:https'", 'sending'],
    ["import { request as httpsRequest } from 'node:https'", 'sending'],
    ["import { get } from 'node:http'", 'sending'],
    ["import https from 'node:https'", 'sending'],
    ["import * as http from 'http'", 'sending'],
    ["import { request } from 'node:http2'", 'sending'],
    ["import axios from 'axios'", 'library'],
    ["import { fetch } from 'undici'", 'library'],
    ["const undici = await import('undici')", 'library'],
    ['const fetcher = new HttpsGuardedFetcher()', 'guarded']
  ]) {
    it(`is refused: ${code}`, () => {
      const found = problems(code)
      if (expected === undefined) assert.deepEqual(found, [])
      else assert.ok(found.includes(expected), `${code} → ${found.join()}`)
    })
  }

  for (const code of [
    "import { createServer, type IncomingMessage } from 'node:http'",
    "import type { IncomingMessage } from 'node:http'",
    "import { type request } from 'node:https'",
    'const answer = await door.fetch(spec)',
    'const answer = await this.requests.fetch(spec)',
    'interface Requests { fetch(spec: Spec): Promise<Answer> }',
    'function read(fetch: (url: string) => Promise<string>) { return fetch(address) }',
    'class Page { async fetch(): Promise<string> { return "" } }',
    "import { z } from 'zod'"
  ]) {
    it(`is allowed: ${code}`, () => {
      assert.deepEqual(problems(code), [])
    })
  }

  it('is allowed in a file that is listed, and only there', () => {
    const [first] = AROUND_THE_DOOR
    assert.deepEqual(problems("import { request } from 'node:https'", first.file), [])
    assert.deepEqual(problems("import { request } from 'node:https'", 'packages/modules/src/search/other.ts'), [
      'sending'
    ])
  })
})

describe('what goes around the door on purpose', () => {
  it('lists each file once, with its reason', () => {
    assert.equal(new Set(AROUND_THE_DOOR.map(({ file }) => file)).size, AROUND_THE_DOOR.length)
    for (const { file, reason } of AROUND_THE_DOOR) assert.ok(reason.length > 20, `${file} has no reason`)
  })

  for (const { file } of AROUND_THE_DOOR) {
    it(`is still needed by ${file}`, () => {
      // The file as it stands, under a name that is not listed: it must still send a request of its own, or its place in the catalog is a loophole
      const code = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
      const found = linter.verify(code, config, { filename: '/repository/packages/modules/src/unlisted.ts' })
      assert.ok(
        found.some((message) => ['fetch', 'sending', 'library', 'guarded'].includes(message.messageId ?? '')),
        `${file} sends no request around the door: take it out of eslint/outside-door.mjs`
      )
    })
  }
})
