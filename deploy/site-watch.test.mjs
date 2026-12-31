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
  *alarm-switches*) echo "switches $*" >>"$FAKE_LOG"; [ -z "\${FAKE_SWITCHES_DOWN:-}" ] || exit 22; printf '%s' "\${FAKE_SWITCHES:-}" ;;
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
      assert.equal(output(), 'told=up\nanswers=yes\nswitches=unknown\n')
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
    assert.equal(output(), 'told=down\nanswers=no\nswitches=unknown\n')

    assert.equal(watch({ FAKE_LOST: '9', WAS: 'down' }).status, 0)
    assert.equal(lines('message ').length, 0)
    assert.equal(output(), 'told=down\nanswers=no\nswitches=unknown\n')

    assert.equal(watch({ WAS: 'down' }).status, 0)
    assert.match(lines('message ')[0], /text=🟢 OK outside check: .* answers again/)
    assert.equal(output(), 'told=up\nanswers=yes\nswitches=unknown\n')
  })

  it('keeps what the chat was told when a message does not go, so that the next run tells it', () => {
    const red = watch({ FAKE_LOST: '9', FAKE_ALARM_FAIL: '1' })
    assert.equal(red.status, 1)
    assert.equal(output(), 'told=up\nanswers=no\nswitches=unknown\n')

    const green = watch({ WAS: 'down', FAKE_ALARM_FAIL: '1' })
    assert.equal(green.status, 1)
    assert.equal(output(), 'told=down\nanswers=yes\nswitches=unknown\n')
    assert.doesNotMatch(red.stderr + green.stderr, /secret-token|100500/)
  })

  describe('the switches of the alarm chat (I-245)', () => {
    const OFF = (...kinds) => JSON.stringify({ off: kinds })

    it('asks the site for them only when it answers, and hands on what it read: the names that are off, or a dash', () => {
      assert.equal(watch({ FAKE_SWITCHES: OFF('disk_full', 'site_not_answering') }).status, 0)
      assert.match(lines('switches ')[0], /https:\/\/example\.com\/api\/alarm-switches/)
      assert.match(output(), /switches=disk_full,site_not_answering\n$/)

      watch({ FAKE_SWITCHES: OFF() })
      assert.match(output(), /switches=-\n$/)

      watch({ FAKE_LOST: '9', FAKE_SWITCHES: OFF('disk_full') })
      assert.equal(lines('switches ').length, 0)
    })

    it('keeps the copy it was given when the site does not answer or answers what is not the list', () => {
      watch({ SWITCHES: 'disk_full', FAKE_SWITCHES_DOWN: '1' })
      assert.match(output(), /switches=disk_full\n$/)
      watch({ SWITCHES: 'disk_full', FAKE_SWITCHES: '<html>maintenance</html>' })
      assert.match(output(), /switches=disk_full\n$/)
      watch({ SWITCHES: 'disk_full', FAKE_LOST: '9' })
      assert.match(output(), /switches=disk_full\n$/)
    })

    it('tells nothing of the site while its kind is off, by what it read or by its copy, and leaves what the chat holds', () => {
      const down = watch({ FAKE_LOST: '9', FAKE_SWITCHES: OFF() })
      assert.equal(lines('message ').length, 1)
      assert.equal(down.status, 0)

      // Off by the copy, the site not answering: no red
      assert.equal(watch({ FAKE_LOST: '9', SWITCHES: 'site_not_answering' }).status, 0)
      assert.equal(lines('message ').length, 0)
      assert.match(output(), /^told=up\nanswers=no\n/)

      // Off by what it reads, the site back: no green, and WAS stays down
      const back = watch({ WAS: 'down', FAKE_SWITCHES: OFF('site_not_answering') })
      assert.equal(lines('message ').length, 0)
      assert.match(output(), /^told=down\nanswers=yes\n/)
      assert.match(back.stdout, /the kind site_not_answering is switched off/)
    })

    it('tells at the next run what goes on when the kind is switched on again', () => {
      watch({ FAKE_LOST: '9', SWITCHES: 'site_not_answering' })
      assert.equal(lines('message ').length, 0)

      watch({ FAKE_LOST: '9', SWITCHES: '-' })

      assert.equal(lines('message ').length, 1)
      assert.match(output(), /^told=down\nanswers=no\n/)
    })

    it('takes no answer of several lines for the list, though one of its lines is one, and writes nothing of it to the output', () => {
      watch({ FAKE_SWITCHES: `${OFF('disk_full')}\ntold=down` })

      assert.equal(output(), 'told=up\nanswers=yes\nswitches=unknown\n')
    })

    it('sends when there is no copy, or one that cannot be read', () => {
      for (const SWITCHES of ['unknown', 'site_not_answering;rm', '{"off":[]}', '']) {
        watch({ FAKE_LOST: '9', SWITCHES })
        assert.equal(lines('message ').length, 1, SWITCHES)
        assert.match(output(), /switches=unknown\n$/)
      }
    })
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
    // The steps that hold what the chat was told, which the next run looks for by their names
    for (const state of ['down', 'up']) {
      assert.ok(WORKFLOW.includes(`- name: The chat holds the site as ${state}\n`), state)
    }
    // And the one that holds the copy of the switches, whose name is made of it
    assert.ok(WORKFLOW.includes('- name: The copy of the switches is ${{ steps.ask.outputs.switches }}\n'))
  })

  // The workflow's own step, against a stand-in for gh: run ids newest first in RUNS, the steps of run N in the file steps-N
  it('takes what the chat was told from the newest earlier run of the branch that holds something', () => {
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
    steps(3, 'failure Ask the site', 'skipped The chat holds the site as down', 'skipped The chat holds the site as up')
    steps(2, 'success The chat holds the site as down', 'skipped The chat holds the site as up')
    steps(1, 'skipped The chat holds the site as down', 'success The chat holds the site as up')
    const was = (runs) => {
      rmSync(env.GITHUB_OUTPUT, { force: true })
      const result = spawnSync('bash', ['-e', '-c', script], {
        env: { ...env, RUNS: runs, STEPS: folder, GITHUB_REPOSITORY: 'o/r' },
        encoding: 'utf8'
      })
      assert.equal(result.status, 0, result.stderr)
      return output()
    }

    assert.equal(was(''), 'was=up\nswitches=unknown\n')
    assert.equal(was('3 2 1'), 'was=down\nswitches=unknown\n')
    assert.equal(was('1 2'), 'was=up\nswitches=unknown\n')

    // The copy of the switches is the newest one that a run kept, whatever run held what the chat was told
    steps(3, 'failure Ask the site', 'success The copy of the switches is disk_full,site_not_answering')
    steps(2, 'success The chat holds the site as down', 'success The copy of the switches is -')
    assert.equal(was('3 2 1'), 'was=down\nswitches=disk_full,site_not_answering\n')
    assert.equal(was('2 1'), 'was=down\nswitches=-\n')
    assert.match(script, /branch=\$GITHUB_REF_NAME&/)
  })
})
