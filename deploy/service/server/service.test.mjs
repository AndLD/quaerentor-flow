// What service.sh tells the alarm chat of a deployment, against stand-ins for git, the container runtime and curl. The deployment itself is
// rehearsed with real containers by rehearsal.sh.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, it } from 'node:test'

const path = (name) => fileURLToPath(new URL(name, import.meta.url))
const TOKEN = '123456:secret-token'
const PREFIX = 'registry.test/owner'
const FIRST = 'a'.repeat(40)
const SECOND = 'b'.repeat(40)
// Another commit for a deployment of the same second: two of one commit would share the release's folder
const THIRD = 'c'.repeat(40)
const FOURTH = 'd'.repeat(40)
// The version that the stand-in for git reads from a commit, and the short commit beside it
const FIRST_NAME = '9.0.0-a (aaaaaaaaaaaa)'
const SECOND_NAME = '9.0.0-b (bbbbbbbbbbbb)'
const THIRD_NAME = '9.0.0-c (cccccccccccc)'

const STUBS = {
  // A release's folder is named by the second and the commit: each call of the script has a second of its own, so that one commit can be
  // deployed twice
  date: `#!/bin/sh
count="$(cat "$FAKE_LOG.seconds" 2>/dev/null || echo 0)"
echo $((count + 1)) >"$FAKE_LOG.seconds"
printf '20270101T0000%02d\\n' "$((count + 1))"
`,
  git: `#!/bin/sh
shift 2
[ "$1" != show ] || printf '{\\n  "name": "quaerentor-flow",\\n  "version": "9.0.0-%.1s",\\n  "engines": {\\n    "version": "1"\\n  }\\n}\\n' "$2"
`,
  // FAKE_MIGRATION_FAIL fails the migration's one-off container; FAKE_UNHEALTHY names the commits whose release does not become healthy;
  // FAKE_STORE_FAIL lists the commits whose waiting list is never started, and FAKE_STORE_FAILS_ONCE fails the first try of any
  docker: `#!/bin/sh
case "$*" in
  *login*) cat >/dev/null ;;
  *" run --rm "*) [ -z "\${FAKE_MIGRATION_FAIL:-}" ] || exit 1 ;;
  *" start-waiting-list")
    commit="$(cat "$(dirname "$3")/commit")"
    echo "start-waiting-list $commit" >>"$FAKE_LOG"
    if [ -n "\${FAKE_STORE_FAILS_ONCE:-}" ] && [ ! -e "$FAKE_LOG.failed" ]; then touch "$FAKE_LOG.failed"; exit 1; fi
    case " \${FAKE_STORE_FAIL:-} " in *" $commit "*) exit 1 ;; esac ;;
  *" exec -T runner "*) echo "rotation: $*" >>"$FAKE_LOG" ;;
  *" up -d "*)
    case " \${FAKE_UNHEALTHY:-} " in *" $(cat "$(dirname "$3")/commit") "*) exit 1 ;; esac ;;
esac
`,
  curl: `#!/bin/sh
echo "curl $*" >>"$FAKE_LOG"
cat >/dev/null
[ -z "\${FAKE_ALARM_FAIL:-}" ] || { echo "curl: (22) error for bot123456:secret-token" >&2; exit 22; }
`
}

describe('what service.sh tells the alarm chat', () => {
  let folder
  let env

  const state = (name) => join(folder, 'state', name)
  const told = () =>
    (existsSync(env.FAKE_LOG) ? readFileSync(env.FAKE_LOG, 'utf8') : '')
      .split('\n')
      .filter((line) => line.includes('text='))
      .map((line) => line.slice(line.indexOf('text=') + 5))
  const forget = () => rmSync(env.FAKE_LOG, { force: true })
  const service = (args, input = '') =>
    spawnSync('sh', [path('./service.sh'), ...args], { env, input, encoding: 'utf8' })
  const deploy = (commit, ...options) => deployWith([], commit, ...options)
  const deployWith = (values, commit, ...options) =>
    service(
      ['deploy', commit, ...options],
      [
        'user',
        'registry-token',
        'SITE_DOMAIN=example.com',
        ...values,
        ...['API', 'RUNNER', 'WEB'].map(
          (name) => `${name}_IMAGE=${PREFIX}/quaerentor-${name.toLowerCase()}@sha256:${'0'.repeat(64)}`
        )
      ].join('\n') + '\n'
    )
  const deployed = (commit) => {
    const result = deploy(commit)
    assert.equal(result.status, 0, result.stderr)
  }
  // The message as the server sends it: its name stands for the @
  const said = (message) => message.replace('@', hostname())

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'service-'))
    const bin = join(folder, 'bin')
    mkdirSync(bin)
    for (const [name, script] of Object.entries(STUBS)) {
      writeFileSync(join(bin, name), script)
      chmodSync(join(bin, name), 0o755)
    }
    mkdirSync(join(folder, 'state'))
    writeFileSync(state('monitoring.env'), `ALARM_TELEGRAM_TOKEN=${TOKEN}\nALARM_TELEGRAM_CHAT=-100500\n`)
    env = {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: folder,
      SERVICE_ROOT: folder,
      SERVICE_RUNTIME: 'docker',
      SERVICE_LOCKED: '1',
      SERVICE_IMAGE_PREFIX: PREFIX,
      SERVICE_ANY_COMMIT: '1',
      SERVICE_RETRY_SECONDS: '0',
      FAKE_LOG: join(folder, 'log')
    }
  })

  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  it('tells a new release with its version and commit, once, and says when it stands by', () => {
    const result = deploy(FIRST, '--standby')

    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${FIRST_NAME}, standing by`)])
    forget()
    deployed(SECOND)
    assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${SECOND_NAME}`)])
  })

  describe('a deployment of what already runs (I-244)', () => {
    const SAME_COMMIT_ONLY_SETTINGS = ['SOMETHING_NEW=1']
    const output = (result) => result.stdout + result.stderr
    const withImages = (digest) => (commit) =>
      service(
        ['deploy', commit],
        ['user', 'registry-token', 'SITE_DOMAIN=example.com']
          .concat(
            ['API', 'RUNNER', 'WEB'].map(
              (name) => `${name}_IMAGE=${PREFIX}/quaerentor-${name.toLowerCase()}@sha256:${digest.repeat(64)}`
            )
          )
          .join('\n') + '\n'
      )

    it('tells the first deployment, and does not tell the same commit with the same services again, which says so in its output', () => {
      deployed(FIRST)
      assert.equal(told().length, 1)
      forget()

      const again = deployWith(SAME_COMMIT_ONLY_SETTINGS, FIRST)

      assert.equal(again.status, 0, again.stderr)
      assert.deepEqual(told(), [])
      assert.match(output(again), /the alarm chat was not told: 9\.0\.0-a \(aaaaaaaaaaaa\) already ran/)
      assert.match(again.stdout, new RegExp(`deployed ${FIRST}`))
      assert.equal(readFileSync(state('previous'), 'utf8').trim().endsWith('aaaaaaaaaaaa'), true)
    })

    it('tells another commit, even after the same one was deployed again', () => {
      deployed(FIRST)
      deployed(FIRST)
      forget()

      deployed(SECOND)

      assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${SECOND_NAME}`)])
    })

    it('tells the same commit with other images', () => {
      assert.equal(withImages('0')(FIRST).status, 0)
      forget()

      assert.equal(withImages('1')(FIRST).status, 0)

      assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${FIRST_NAME}`)])
    })

    it('tells a server that passes from standing by to serving, and not one that stands by again', () => {
      assert.equal(deploy(FIRST, '--standby').status, 0)
      forget()

      assert.equal(deploy(FIRST, '--standby').status, 0)
      assert.deepEqual(told(), [])

      assert.equal(deploy(FIRST).status, 0)
      assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${FIRST_NAME}`)])
      forget()

      deployed(FIRST)
      assert.deepEqual(told(), [])
    })

    it('tells the same commit when the service was stopped, since it runs again', () => {
      deployed(FIRST)
      assert.equal(service(['stop']).status, 0)
      forget()

      deployed(FIRST)

      assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${FIRST_NAME}`)])
    })

    it('tells a failure and a way back always, also for the commit that runs', () => {
      deployed(FIRST)
      forget()
      env.FAKE_MIGRATION_FAIL = '1'
      assert.equal(deploy(FIRST).status, 1)
      assert.equal(told().length, 1)
      delete env.FAKE_MIGRATION_FAIL

      forget()
      env.FAKE_UNHEALTHY = FIRST
      assert.equal(deploy(FIRST).status, 1)
      assert.equal(told().length, 1)
      delete env.FAKE_UNHEALTHY

      deployed(SECOND)
      forget()
      assert.equal(service(['rollback']).status, 0)
      assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: went back to ${FIRST_NAME}`)])
    })

    it('works with the state that 0.2.16 left: a current release without a trace of this change, and one with files missing', () => {
      deployed(FIRST)
      const [release] = readdirSync(join(folder, 'releases'))
      // The state is the same files as before: a release folder with its commit, services and stack.env, and the pointers
      for (const name of ['commit', 'services', 'stack.env', 'compose.yaml']) {
        assert.equal(existsSync(join(folder, 'releases', release, name)), true, name)
      }
      forget()
      deployed(FIRST)
      assert.deepEqual(told(), [])

      rmSync(join(folder, 'releases', readFileSync(state('current'), 'utf8').trim(), 'services'))
      deployed(FIRST)
      assert.equal(told().length, 1)
    })

    it('fails no deployment when the chat cannot be told, and says nothing of a message it did not send', () => {
      deployed(FIRST)
      env.FAKE_ALARM_FAIL = '1'

      const same = deploy(FIRST)
      assert.equal(same.status, 0, same.stderr)
      assert.doesNotMatch(output(same), /secret-token|-100500/)

      const other = deploy(SECOND)
      assert.equal(other.status, 0, other.stderr)
      assert.match(other.stderr, /the alarm chat was not told$/m)
    })
  })

  describe('the switches of the alarm chat (I-245)', () => {
    // The copy that monitoring.sh keeps of what the website answered: the names of the kinds that are off
    const copyOff = (...kinds) => writeFileSync(state('alarm-switches'), JSON.stringify({ off: kinds }) + '\n')

    it('sends every kind at the first deployment, which has no copy of the switches yet', () => {
      deployed(FIRST)

      assert.equal(told().length, 1)
    })

    it('does not tell a deployment that an admin switched off, and says nothing of the failures and the way back, which are kinds of their own', () => {
      copyOff('deployed')
      deployed(FIRST)
      assert.deepEqual(told(), [])

      deployed(SECOND)
      assert.deepEqual(told(), [])
      env.FAKE_UNHEALTHY = THIRD
      assert.equal(deploy(THIRD).status, 1)
      assert.equal(told().length, 1)
      assert.match(told()[0], /DEPLOYMENT FAILED/)

      forget()
      delete env.FAKE_UNHEALTHY
      assert.equal(service(['rollback']).status, 0)
      assert.match(told()[0], /went back to/)
    })

    it('does not tell a failed deployment or a way back that an admin switched off', () => {
      deployed(FIRST)
      deployed(SECOND)
      forget()
      copyOff('deployment_failed', 'deployment_taken_back')

      env.FAKE_UNHEALTHY = THIRD
      assert.equal(deploy(THIRD).status, 1)
      delete env.FAKE_UNHEALTHY
      assert.equal(service(['rollback']).status, 0)

      assert.deepEqual(told(), [])
    })

    it('tells when the copy cannot be read', () => {
      writeFileSync(state('alarm-switches'), '{"off":["deployed"')

      deployed(FIRST)

      assert.equal(told().length, 1)
    })
  })

  it('tells a rollback by hand, and nothing when the service is stopped, started or looked at', () => {
    deployed(FIRST)
    deployed(SECOND)
    forget()

    for (const command of ['status', 'stop', 'up']) assert.equal(service([command]).status, 0, command)
    assert.deepEqual(told(), [])
    const result = service(['rollback'])

    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: went back to ${FIRST_NAME}`)])
  })

  it('tells a failed migration, with the release that still runs or that none does', () => {
    env.FAKE_MIGRATION_FAIL = '1'
    assert.equal(deploy(FIRST).status, 1)
    assert.deepEqual(told(), [
      said(`🔴 ↩️ DEPLOYMENT FAILED @: the migration of the store failed for ${FIRST_NAME}; no release runs`)
    ])

    delete env.FAKE_MIGRATION_FAIL
    deployed(SECOND)
    forget()
    env.FAKE_MIGRATION_FAIL = '1'
    assert.equal(deploy(THIRD).status, 1)
    assert.deepEqual(told(), [
      said(
        `🔴 ↩️ DEPLOYMENT FAILED @: the migration of the store failed for ${THIRD_NAME}; running now: ${SECOND_NAME}`
      )
    ])

    forget()
    assert.equal(service(['stop']).status, 0)
    assert.equal(deploy(FOURTH).status, 1)
    assert.match(told()[0], /; no release runs$/)
  })

  it('tells a release that did not become healthy, with what runs after it', () => {
    env.FAKE_UNHEALTHY = FIRST
    assert.equal(deploy(FIRST).status, 1)
    assert.deepEqual(told(), [said(`🔴 ↩️ DEPLOYMENT FAILED @: ${FIRST_NAME} did not become healthy; no release runs`)])

    delete env.FAKE_UNHEALTHY
    deployed(SECOND)
    forget()
    env.FAKE_UNHEALTHY = THIRD
    assert.equal(deploy(THIRD).status, 1)
    assert.deepEqual(told(), [
      said(`🔴 ↩️ DEPLOYMENT FAILED @: ${THIRD_NAME} did not become healthy; running now: ${SECOND_NAME}`)
    ])

    forget()
    env.FAKE_UNHEALTHY = `${SECOND} ${FOURTH}`
    assert.equal(deploy(FOURTH).status, 1)
    assert.match(told()[0], /; no release runs: the one before did not come back$/)
    assert.equal(told().length, 1)
  })

  it('tells a rollback by hand that did not become healthy', () => {
    deployed(FIRST)
    deployed(SECOND)
    forget()

    env.FAKE_UNHEALTHY = FIRST
    assert.equal(service(['rollback']).status, 1)
    assert.deepEqual(told(), [
      said(
        `🔴 ↩️ DEPLOYMENT FAILED @: going back to ${FIRST_NAME}: it did not become healthy; running now: ${SECOND_NAME}`
      )
    ])

    forget()
    env.FAKE_UNHEALTHY = `${FIRST} ${SECOND}`
    assert.equal(service(['rollback']).status, 1)
    assert.match(told()[0], /; no release runs: the current one did not come back$/)
  })

  const tries = (commit) =>
    readFileSync(env.FAKE_LOG, 'utf8')
      .split('\n')
      .filter((line) => line === `start-waiting-list ${commit}`).length

  it('takes a release whose waiting list is started at the second try', () => {
    env.FAKE_STORE_FAILS_ONCE = '1'

    deployed(FIRST)

    assert.equal(tries(FIRST), 2)
    assert.deepEqual(told(), [said(`🟢 🚀 DEPLOYED @: ${FIRST_NAME}`)])
  })

  it('brings the release before back when the waiting list cannot be started in three tries', () => {
    deployed(FIRST)
    forget()
    env.FAKE_STORE_FAIL = SECOND

    const result = deploy(SECOND)

    assert.equal(result.status, 1)
    assert.match(result.stderr, /the one before \(a{40}\) is back/)
    assert.equal(tries(SECOND), 3)
    assert.equal(tries(FIRST), 1)
    assert.deepEqual(told(), [
      said(`🔴 ↩️ DEPLOYMENT FAILED @: ${SECOND_NAME} did not become healthy; running now: ${FIRST_NAME}`)
    ])
  })

  it('fails no deployment when the message does not go, and prints nothing of the token', () => {
    env.FAKE_ALARM_FAIL = '1'

    const result = deploy(FIRST)

    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, new RegExp(`deployed ${FIRST}`))
    assert.match(result.stderr, /the alarm chat was not told/)
    assert.doesNotMatch(result.stdout + result.stderr, /secret-token|-100500/)
    assert.equal(readFileSync(state('current'), 'utf8').includes('aaaaaaaaaaaa'), true)

    env.FAKE_MIGRATION_FAIL = '1'
    const failed = deploy(SECOND)
    assert.equal(failed.status, 1)
    assert.match(failed.stderr, /the migration of the store failed; nothing was replaced/)
    assert.doesNotMatch(failed.stdout + failed.stderr, /secret-token/)
  })

  it("gives the alarm chat's two values to the API's environment file alone", () => {
    const values = [`ALARM_TELEGRAM_TOKEN=${TOKEN}`, 'ALARM_TELEGRAM_CHAT=-100500']

    const result = deployWith(values, FIRST)

    assert.equal(result.status, 0, result.stderr)
    assert.doesNotMatch(result.stdout + result.stderr, /secret-token|-100500/)
    const [release] = readdirSync(join(folder, 'releases'))
    const fileOf = (name) => readFileSync(join(folder, 'releases', release, name), 'utf8')
    assert.match(fileOf('api.env'), new RegExp(`^ALARM_TELEGRAM_TOKEN='${TOKEN}'$`, 'm'))
    assert.match(fileOf('api.env'), /^ALARM_TELEGRAM_CHAT='-100500'$/m)
    for (const name of ['runner.env', 'web.env', 'stack.env']) assert.doesNotMatch(fileOf(name), /ALARM_/)
  })

  it("gives the clean-up of the candidates to the runner's environment file alone (I-176)", () => {
    const result = deployWith(['CANDIDATES_CLEANUP_ENABLED=true', 'CANDIDATES_CLEANUP_DAYS=14'], FIRST)

    assert.equal(result.status, 0, result.stderr)
    const [release] = readdirSync(join(folder, 'releases'))
    const fileOf = (name) => readFileSync(join(folder, 'releases', release, name), 'utf8')
    assert.match(fileOf('runner.env'), /^CANDIDATES_CLEANUP_ENABLED='true'$/m)
    assert.match(fileOf('runner.env'), /^CANDIDATES_CLEANUP_DAYS='14'$/m)
    for (const name of ['api.env', 'web.env', 'stack.env']) assert.doesNotMatch(fileOf(name), /CANDIDATES_CLEANUP/)
  })

  describe('the address the proxy takes the ports 80 and 443 on (I-104)', () => {
    const bindOf = () => {
      const [release] = readdirSync(join(folder, 'releases'))
      const stack = readFileSync(join(folder, 'releases', release, 'stack.env'), 'utf8')
      assert.doesNotMatch(stack, /^HTTPS?_BIND=/m)
      return stack.match(/^CADDY_BIND='(.*)'$/m)?.[1]
    }

    it('is every address, IPv4 and IPv6, on a server, which the rehearsal variables do not reach', () => {
      assert.equal(deploy(FIRST).status, 0)
      assert.equal(bindOf(), '')
    })

    it('stays every address for any value of the rehearsal variables but 1', () => {
      env.SERVICE_REHEARSAL_LOOPBACK = 'yes'
      env.SERVICE_REHEARSAL_IPV6 = 'yes'
      assert.equal(deploy(FIRST).status, 0)
      assert.equal(bindOf(), '')
    })

    it('stays every address when only the rehearsal variable of IPv6 is set', () => {
      env.SERVICE_REHEARSAL_IPV6 = '1'
      assert.equal(deploy(FIRST).status, 0)
      assert.equal(bindOf(), '')
    })

    it("is this machine's own address in the rehearsal, which a runner's listener on 127.0.0.2:443 cannot block", () => {
      env.SERVICE_REHEARSAL_LOOPBACK = '1'
      assert.equal(deploy(FIRST).status, 0)
      assert.equal(bindOf(), '127.0.0.1')
    })

    it("is the machine's own IPv4 and IPv6 address in a rehearsal on a runner that has the second (I-214)", () => {
      env.SERVICE_REHEARSAL_LOOPBACK = '1'
      env.SERVICE_REHEARSAL_IPV6 = '1'
      assert.equal(deploy(FIRST).status, 0)
      assert.equal(bindOf(), '127.0.0.1 [::1]')
    })

    it('is this machine alone for a server that stands by', () => {
      assert.equal(deploy(FIRST, '--standby').status, 0)
      assert.equal(bindOf(), '127.0.0.1')
    })
  })

  describe('rotate-secrets', () => {
    const rotation = () =>
      (existsSync(env.FAKE_LOG) ? readFileSync(env.FAKE_LOG, 'utf8') : '')
        .split('\n')
        .filter((line) => line.startsWith('rotation: '))
        .map((line) => line.slice(line.indexOf(' exec ') + 6))

    it("runs the runner's job in the runner's container, with what it was asked", () => {
      deployed(FIRST)

      for (const args of [['run'], ['check'], ['check', 'first']]) {
        assert.equal(service(['rotate-secrets', ...args]).status, 0, args.join(' '))
      }

      assert.deepEqual(rotation(), [
        '-T runner node apps/runner/dist/rotate-secrets.js run',
        '-T runner node apps/runner/dist/rotate-secrets.js check',
        '-T runner node apps/runner/dist/rotate-secrets.js check first'
      ])
    })

    it('says so on a server that stands by, which holds no private key, and runs nothing', () => {
      assert.equal(deploy(FIRST, '--standby').status, 0)

      const result = service(['rotate-secrets', 'run'])

      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /stands by: it has no runner/)
      assert.deepEqual(rotation(), [])
    })

    it('fails where nothing is deployed, so that a check never reads as clear, and is told of in the usage', () => {
      const result = service(['rotate-secrets', 'check'])

      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /nothing is deployed/)
      assert.match(service(['nonsense']).stderr, /rotate-secrets run \| check \[old key id\]/)
    })
  })

  it('deploys on a server whose alarm is not set', () => {
    rmSync(state('monitoring.env'))

    const result = deploy(FIRST)

    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(told(), [])
  })
})
