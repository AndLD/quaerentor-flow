// The tests of the helper of the project's own harness settings (I-158): the defaults of a missing file, the refusal of a bad value or key, the write of the default.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { CUSTOM_FILE, DEFAULTS, parseCustom, readCustom, withWavesDefault } from './custom.mjs'

let dir
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'harness-custom-'))
})
after(() => rmSync(dir, { recursive: true, force: true }))

describe('the project settings', () => {
  it('reads a missing file as the defaults: waves off, rows of six', () => {
    assert.deepEqual(readCustom(dir), { waves: { default: 'off', rowLimit: 6 } })
    assert.deepEqual(DEFAULTS.waves, { default: 'off', rowLimit: 6 })
  })

  it('reads a file that leaves a setting out as the default of that setting', () => {
    assert.deepEqual(parseCustom('{"waves":{"default":"on"}}').custom, { waves: { default: 'on', rowLimit: 6 } })
    assert.deepEqual(parseCustom('{"about":"x"}').custom, { about: 'x', waves: { default: 'off', rowLimit: 6 } })
    assert.deepEqual(parseCustom('{}').custom, { waves: { default: 'off', rowLimit: 6 } })
  })

  for (const [name, text, problem] of [
    ['a text that is not JSON', '{', 'is not JSON'],
    ['a file that is not an object', '[]', 'is not an object'],
    ['a key it does not know', '{"wave":{}}', 'keys it does not know: wave'],
    ['a text "about" that is not a text', '{"about":1}', '"about" is not a text'],
    ['"waves" that is not an object', '{"waves":"on"}', '"waves" is not an object'],
    ['a setting of the waves it does not know', '{"waves":{"rowlimit":3}}', 'keys it does not know: rowlimit'],
    ['a default that is not on or off', '{"waves":{"default":"maybe"}}', '"waves.default" is "maybe"'],
    ['a default that is a boolean', '{"waves":{"default":true}}', '"waves.default" is true'],
    ['a row limit of zero', '{"waves":{"rowLimit":0}}', '"waves.rowLimit" is 0'],
    ['a row limit that is a text', '{"waves":{"rowLimit":"6"}}', '"waves.rowLimit" is "6"']
  ]) {
    it(`refuses ${name}`, () => {
      const { custom, problems } = parseCustom(text)
      assert.equal(custom, null)
      assert.match(problems.join('\n'), new RegExp(problem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    })
  }

  it('throws what it refuses, with the path of the file, when it reads one', () => {
    writeFileSync(join(dir, CUSTOM_FILE), '{"waves":{"default":"sometimes"}}')
    assert.throws(() => readCustom(dir), /harness-custom\.json: "waves\.default" is "sometimes"/)
    writeFileSync(join(dir, CUSTOM_FILE), '{"waves":{"default":"on","rowLimit":4}}')
    assert.deepEqual(readCustom(dir), { waves: { default: 'on', rowLimit: 4 } })
  })

  it('sets the default and changes nothing else', () => {
    const custom = { about: 'x', waves: { default: 'off', rowLimit: 4 } }
    assert.deepEqual(withWavesDefault(custom, 'on'), { about: 'x', waves: { default: 'on', rowLimit: 4 } })
    assert.deepEqual(custom.waves, { default: 'off', rowLimit: 4 })
    assert.throws(() => withWavesDefault(custom, 'maybe'), /"on" or "off"/)
  })
})
