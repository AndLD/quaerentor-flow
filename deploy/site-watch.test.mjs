// The outside check of the site (site-watch.sh, I-68) against a stand-in for curl that writes down what it was asked, and its workflow.
// Run: npm run test:deploy
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, it } from 'node:test'

const TOKEN = '123456:secret-token'
const SCRIPT = fileURLToPath(new URL('./site-watch.sh', import.meta.url))
const WORKFLOW = readFileSync(new URL('../.github/workflows/site-watch.yml', import.meta.url), 'utf8')

// The site answers from its FAKE_LOST-th look on; a message does not go while FAKE_ALARM_FAIL is set
const CURL = `#!/bin/sh
case "$*" in
  *--config*) echo "message $*" >>"$FAKE_LOG"; cat >/dev/null; [ -z "\${FAKE_ALARM_FAIL:-}" ] || exit 22 ;;
  *) echo "look $*" >>"$FAKE_LOG"; [ "$(grep -c '^look ' "$FAKE_LOG")" -gt "\${FAKE_LOST:-0}" ] || exit 22 ;;
esac
`

describe('the outside check of the site', () => {
  let folder
  let env

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'site-watch-'))
    writeFileSync(join(folder, 'curl'), CURL)
    chmodSync(join(folder, 'curl'), 0o755)
    env = {
      PATH: `${folder}:${process.env.PATH}`,
      SITE_URL: 'https://example.com/api/ready',
      ALARM_TELEGRAM_TOKEN: TOKEN,
      ALARM_TELEGRAM_CHAT: '-100500',
      SITE_WATCH_PAUSE_SECONDS: '0',
      FAKE_LOG: join(folder, 'log'),
      GITHUB_OUTPUT: join(folder, 'output')
    }
  })

  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  const watch = (extra = {}) => {
    rmSync(env.FAKE_LOG, { force: true })
    rmSync(env.GITHUB_OUTPUT, { force: true })
    return spawnSync('sh', [SCRIPT], { env: { ...env, ...extra }, encoding: 'utf8' })
  }
  const lines = (start) =>
    (existsSync(env.FAKE_LOG) ? readFileSync(env.FAKE_LOG, 'utf8') : '').split('\n').filter((l) => l.startsWith(start))
  const output = () => (existsSync(env.GITHUB_OUTPUT) ? readFileSync(env.GITHUB_OUTPUT, 'utf8') : '')

  it('says nothing while the site answers, also after one lost request', () => {
    for (const lost of ['0', '1']) {
      assert.equal(watch({ FAKE_LOST: lost }).status, 0)
      assert.equal(lines('message ').length, 0)
      assert.equal(output(), 'told=up\nanswers=yes\n')
    }
  })

  it('tells the chat once, in red, when three looks find no answer, and in green once it answers again', () => {
    assert.equal(watch({ FAKE_LOST: '9' }).status, 0)
    assert.equal(lines('look ').length, 3)
    assert.equal(lines('message ').length, 1)
    assert.match(
      lines('message ')[0],
      /text=🔴 ALARM outside check: https:\/\/example\.com\/api\/ready does not answer/
    )
    assert.doesNotMatch(lines('message ')[0], /secret-token/)
    assert.equal(output(), 'told=down\nanswers=no\n')

    assert.equal(watch({ FAKE_LOST: '9', WAS: 'down' }).status, 0)
    assert.equal(lines('message ').length, 0)
    assert.equal(output(), 'told=down\nanswers=no\n')

    assert.equal(watch({ WAS: 'down' }).status, 0)
    assert.match(lines('message ')[0], /text=🟢 OK outside check: .* answers again/)
    assert.equal(output(), 'told=up\nanswers=yes\n')
  })

  it('keeps what the chat was told when a message does not go, so that the next run tells it', () => {
    const red = watch({ FAKE_LOST: '9', FAKE_ALARM_FAIL: '1' })
    assert.equal(red.status, 1)
    assert.equal(output(), 'told=up\nanswers=no\n')

    const green = watch({ WAS: 'down', FAKE_ALARM_FAIL: '1' })
    assert.equal(green.status, 1)
    assert.equal(output(), 'told=down\nanswers=yes\n')
    assert.doesNotMatch(red.stderr + green.stderr, /secret-token|100500/)
  })

  it('fails with the names of the settings that are missing, never their values, and asks nothing', () => {
    const result = watch({ ALARM_TELEGRAM_TOKEN: '', ALARM_TELEGRAM_CHAT: '' })

    assert.equal(result.status, 1)
    assert.match(result.stderr, /not set: ALARM_TELEGRAM_TOKEN ALARM_TELEGRAM_CHAT/)
    assert.equal(lines('look ').length, 0)
    assert.equal(output(), '')
  })

  it('runs every five minutes or by hand, with no right to write, and reads the two secrets of the alarm only', () => {
    const triggers = WORKFLOW.slice(WORKFLOW.indexOf('\non:\n'), WORKFLOW.indexOf('\nconcurrency:'))
    assert.deepEqual(
      [...triggers.matchAll(/^ {2}(\w+):/gm)].map(([, trigger]) => trigger),
      ['schedule', 'workflow_dispatch']
    )
    assert.match(triggers, /cron: '\*\/5 \* \* \* \*'/)
    assert.doesNotMatch(WORKFLOW, /: write\b|secrets: inherit|toJSON\(/)
    assert.deepEqual([...new Set([...WORKFLOW.matchAll(/secrets\.(\w+)/g)].map(([, name]) => name))].sort(), [
      'ALARM_TELEGRAM_CHAT',
      'ALARM_TELEGRAM_TOKEN'
    ])
    // The step that holds what the chat was told is named as the run before it looks for it
    for (const name of ['Ask the site', 'The chat holds the site as down']) {
      assert.ok(WORKFLOW.includes(`- name: ${name}\n`) && WORKFLOW.includes(`${name}`), name)
    }
    assert.match(WORKFLOW, /\^\(success\|failure\) Ask the site\$/)
    assert.match(WORKFLOW, /'success The chat holds the site as down'/)
  })

  // The workflow's own step, against a stand-in for gh: run ids newest first in RUNS, the steps of run N in the file steps-N
  it('takes what the chat was told from the newest earlier run that got as far as asking', () => {
    const from = WORKFLOW.indexOf('run: |', WORKFLOW.indexOf('id: last'))
    const script = WORKFLOW.slice(from, WORKFLOW.indexOf('- name: Ask the site'))
      .split('\n')
      .slice(1)
      .map((line) => line.slice(10))
      .join('\n')
    writeFileSync(
      join(folder, 'gh'),
      `#!/bin/sh
case "$2" in
  */workflows/*) printf '%s\\n' $RUNS ;;
  *) run="\${2%/jobs}"; cat "$STEPS/steps-\${run##*/}" ;;
esac
`
    )
    chmodSync(join(folder, 'gh'), 0o755)
    const steps = (run, ...lines) => writeFileSync(join(folder, `steps-${run}`), lines.join('\n') + '\n')
    steps(3, 'failure What the chat was told last', 'skipped Ask the site')
    steps(2, 'success Ask the site', 'success The chat holds the site as down')
    steps(1, 'success Ask the site', 'skipped The chat holds the site as down')
    const was = (runs) => {
      rmSync(env.GITHUB_OUTPUT, { force: true })
      const result = spawnSync('bash', ['-e', '-c', script], {
        env: { ...env, RUNS: runs, STEPS: folder, GITHUB_REPOSITORY: 'o/r' },
        encoding: 'utf8'
      })
      assert.equal(result.status, 0, result.stderr)
      return output()
    }

    assert.equal(was(''), 'was=up\n')
    assert.equal(was('3 2 1'), 'was=down\n')
    assert.equal(was('1 2'), 'was=up\n')
  })
})
