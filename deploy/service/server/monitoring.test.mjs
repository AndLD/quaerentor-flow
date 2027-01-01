// The watch and the backup of a server (monitoring.sh, backup.sh), against stand-ins for the container runtime, curl and age that write down what
// they were asked. The watch is tried against real containers by watch-rehearsal.sh, the backup by the restore of 16.4 (its log).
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
  statSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, it } from 'node:test'

const path = (name) => fileURLToPath(new URL(name, import.meta.url))
const TOKEN = '123456:secret-token'
const SETTINGS = [
  `ALARM_TELEGRAM_TOKEN=${TOKEN}`,
  'ALARM_TELEGRAM_CHAT=-100500',
  'BACKUP_ENDPOINT=https://ns.compat.objectstorage.eu-frankfurt-1.oraclecloud.com',
  'BACKUP_REGION=eu-frankfurt-1',
  'BACKUP_BUCKET=backups',
  'BACKUP_ACCESS_KEY_ID=key-id',
  'BACKUP_SECRET_ACCESS_KEY=key-secret',
  'BACKUP_AGE_RECIPIENT=age1recipient'
].join('\n')

const STUBS = {
  // `ps` prints the file FAKE_PS, and refuses `.Label` in its format as Podman 4.9.3 does; `run` is the dump (postgres image), the upload (aws-cli image: standard input into FAKE_UPLOADS) or the restore
  runtime: `#!/bin/sh
echo "runtime $*" >>"$FAKE_LOG"
case "$1" in
  ps)
    case "$*" in *'.Label '*) echo "can't evaluate field Label" >&2; exit 125 ;; esac
    cat "$FAKE_PS" ;;
  run)
    case "$*" in
      *pg_dump*) [ -z "\${FAKE_DUMP_FAIL:-}" ] || exit 1; printf 'PGDMP-rows' ;;
      *pg_restore*) cat >"$FAKE_UPLOADS/restored"; echo "PGURL=$PGURL" >>"$FAKE_LOG" ;;
      *s3\\ cp*) [ -z "\${FAKE_UPLOAD_FAIL:-}" ] || exit 1; for last; do :; done; cat >"$FAKE_UPLOADS/\${last##*/}" ;;
    esac ;;
esac
`,
  // The open route of the switches answers FAKE_SWITCHES (nothing while it is not set), or fails with FAKE_SWITCHES_DOWN
  curl: `#!/bin/sh
echo "curl $*" >>"$FAKE_LOG"
case "$*" in
  *alarm-switches*) [ -z "\${FAKE_SWITCHES_DOWN:-}" ] || exit 22; printf '%s' "\${FAKE_SWITCHES:-}" ;;
  *--config*) cat >>"$FAKE_LOG"; [ -z "\${FAKE_ALARM_FAIL:-}" ] || exit 22 ;;
  *) [ -z "\${FAKE_SITE_DOWN:-}" ] || exit 22 ;;
esac
`,
  df: `#!/bin/sh
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\\n/dev/root 100 50 50 %s%% /\\n' "\${FAKE_DISK:-50}"
`,
  // The certificate that the website serves: FAKE_NOT_BEFORE and FAKE_NOT_AFTER, none while they are not set
  openssl: `#!/bin/sh
echo "openssl $*" >>"$FAKE_LOG"
case "$1" in
  s_client) [ -z "\${FAKE_NOT_AFTER:-}" ] || echo CERTIFICATE ;;
  x509) read -r seen || exit 1; printf 'notBefore=%s\\nnotAfter=%s\\n' "$FAKE_NOT_BEFORE" "$FAKE_NOT_AFTER" ;;
esac
`,
  age: `#!/bin/sh
while [ $# -gt 0 ]; do
  case "$1" in
    --output) out="$2"; shift ;;
    --decrypt) mode=decrypt ;;
    --recipient | --identity) shift ;;
    *) in="$1" ;;
  esac
  shift
done
if [ "\${mode:-}" = decrypt ]; then sed 's/^AGE://' "$in" >"$out"; else { printf 'AGE:'; cat "$in"; } >"$out"; fi
`
}

describe('the watch and the backup of a server', () => {
  let folder
  let env

  const sh = (script, ...args) => spawnSync('sh', [path(script), ...args], { env, encoding: 'utf8' })
  const log = () => (existsSync(env.FAKE_LOG) ? readFileSync(env.FAKE_LOG, 'utf8') : '')
  const alarms = () =>
    log()
      .split('\n')
      .filter((line) => line.startsWith('text=') || line.includes('text=')).length
  const state = (name) => join(folder, 'state', name)
  const toldFiles = () => readdirSync(join(folder, 'state')).filter((name) => name.startsWith('alarm-told-'))
  // What the services were told stays, but the watch has to forget it, or that it was told six hours ago
  const forgetTold = () => toldFiles().forEach((name) => rmSync(state(name)))
  const toldSixHoursAgo = () => {
    const then = new Date(Date.now() - 22000_000)
    toldFiles().forEach((name) => utimesSync(state(name), then, then))
  }
  const setProcesses = (lines) => writeFileSync(env.FAKE_PS, lines.join('\n') + '\n')
  const container = (service) => `quaerentor-server-${service}-1`
  const ALL_UP = ['caddy', 'web', 'api', 'redis', 'runner'].map((name) => `${container(name)}|Up 3 minutes (healthy)`)

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'monitoring-'))
    const bin = join(folder, 'bin')
    mkdirSync(bin)
    for (const [name, script] of Object.entries(STUBS)) {
      writeFileSync(join(bin, name), script)
      chmodSync(join(bin, name), 0o755)
    }
    mkdirSync(join(folder, 'uploads'))
    mkdirSync(join(folder, 'state'))
    mkdirSync(join(folder, 'releases/r1'), { recursive: true })
    writeFileSync(join(folder, 'releases/r1/services'), 'caddy web api redis runner\n')
    writeFileSync(join(folder, 'releases/r1/stack.env'), "SITE_DOMAIN='example.com'\nCADDYFILE='Caddyfile.server'\n")
    writeFileSync(
      join(folder, 'releases/r1/api.env'),
      "DIRECT_DATABASE_URL='postgresql://u:p@store.example.com/db?sslmode=require'\n"
    )
    writeFileSync(state('current'), 'r1\n')
    env = {
      PATH: `${bin}:${process.env.PATH}`,
      SERVICE_ROOT: folder,
      SERVICE_RUNTIME: 'runtime',
      SERVICE_RESTART_MARK: join(folder, 'reboot-required'),
      FAKE_LOG: join(folder, 'log'),
      FAKE_PS: join(folder, 'ps'),
      FAKE_UPLOADS: join(folder, 'uploads')
    }
    setProcesses(ALL_UP)
  })

  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  const configure = () =>
    spawnSync('sh', [path('./monitoring.sh'), 'configure'], { env, input: SETTINGS + '\n', encoding: 'utf8' })

  describe('configure', () => {
    it('keeps the settings in a file only its user reads, and keeps the names it was not given', () => {
      assert.equal(configure().status, 0)
      assert.equal(readFileSync(state('monitoring.env'), 'utf8').trim(), SETTINGS)
      assert.equal(statSync(state('monitoring.env')).mode & 0o777, 0o600)

      const again = spawnSync('sh', [path('./monitoring.sh'), 'configure'], {
        env,
        input: 'ALARM_TELEGRAM_CHAT=-7\n',
        encoding: 'utf8'
      })

      assert.equal(again.status, 0)
      const lines = readFileSync(state('monitoring.env'), 'utf8').trim().split('\n')
      assert.equal(lines.length, 8)
      assert.ok(lines.includes('ALARM_TELEGRAM_CHAT=-7'))
      assert.ok(lines.includes(`ALARM_TELEGRAM_TOKEN=${TOKEN}`))
    })

    it('refuses a name it does not know, a quote and an empty input, and says only the line numbers', () => {
      for (const input of ['PATH=/x\n', "ALARM_TELEGRAM_CHAT='1'\n", '']) {
        const result = spawnSync('sh', [path('./monitoring.sh'), 'configure'], { env, input, encoding: 'utf8' })
        assert.equal(result.status, 1, input)
        assert.doesNotMatch(result.stderr, /PATH=|'1'/)
      }
      assert.equal(existsSync(state('monitoring.env')), false)
    })
  })

  describe('the alarm', () => {
    it('refuses to run unset, and sends the chat the text, with the token only on curl’s standard input', () => {
      assert.equal(sh('./monitoring.sh', 'alarm', 'services_down', 'hello').status, 1)

      configure()
      const sent = sh('./monitoring.sh', 'alarm', 'services_down', 'hello')

      assert.equal(sent.status, 0)
      const lines = log().split('\n')
      const call = lines.find((line) => line.startsWith('curl ') && line.includes('text='))
      assert.doesNotMatch(call, /secret-token/)
      assert.match(call, /text=hello/)
      assert.match(call, /chat_id=-100500/)
      assert.match(log(), /api\.telegram\.org\/bot123456:secret-token\/sendMessage/)
    })

    it('refuses a kind that is not on the list, and a call with none, and sends nothing', () => {
      configure()

      for (const args of [['nonsense', 'hello'], ['deployed'], []]) {
        assert.equal(sh('./monitoring.sh', 'alarm', ...args).status, 1, args.join(' '))
      }
      assert.equal(alarms(), 0)
    })

    it('still takes the one text of the scripts of 0.2.16, which run the deployment of this release, by the kind its text tells', () => {
      configure()
      const kinds = [
        ['🟢 🚀 DEPLOYED host: 0.2.17 (abc)', 'deployed'],
        ['🟢 🚀 DEPLOYED host: went back to 0.2.16 (abc)', 'deployment_taken_back'],
        ['🔴 ↩️ DEPLOYMENT FAILED host: x; y', 'deployment_failed'],
        ['🟡 BACKUP FAILED host: the dump was not stored', 'backup_failed']
      ]
      for (const [text, kind] of kinds) {
        env.FAKE_SWITCHES = JSON.stringify({ off: [kind] })
        assert.equal(sh('./monitoring.sh', 'alarm', text).status, 0, text)
      }
      // Each was kept from the chat by the switch of its own kind
      assert.equal(alarms(), 0)

      env.FAKE_SWITCHES = JSON.stringify({ off: [] })
      for (const [text] of kinds) assert.equal(sh('./monitoring.sh', 'alarm', text).status, 0, text)
      assert.equal(alarms(), 4)
      assert.equal(sh('./monitoring.sh', 'alarm', 'some other text').status, 1)
    })

    it('fails when the message does not go', () => {
      configure()
      env.FAKE_ALARM_FAIL = '1'

      const result = sh('./monitoring.sh', 'alarm', 'services_down', 'hello')

      assert.equal(result.status, 1)
      assert.doesNotMatch(result.stderr, /secret-token/)
    })
  })

  describe('check', () => {
    beforeEach(() => {
      configure()
      writeFileSync(state('backup-last'), `${Math.floor(Date.now() / 1000)}\n`)
    })

    it('says nothing while all runs and answers', () => {
      assert.equal(sh('./monitoring.sh', 'check').status, 0)
      assert.equal(alarms(), 0)
    })

    it('rings once for a stopped service, says again after six hours, and says when it works again', () => {
      setProcesses(
        ALL_UP.map((line) =>
          line.startsWith(`${container('api')}|`) ? `${container('api')}|Exited (1) 2 minutes ago` : line
        )
      )

      assert.equal(sh('./monitoring.sh', 'check').status, 0)
      assert.match(log(), /text=🔴 ALARM .*not working: api /)
      assert.equal(alarms(), 1)

      sh('./monitoring.sh', 'check')
      assert.equal(alarms(), 1)

      toldSixHoursAgo()
      sh('./monitoring.sh', 'check')
      assert.match(log(), /text=🔴 STILL NOT WORKING/)

      setProcesses(ALL_UP)
      sh('./monitoring.sh', 'check')
      assert.match(log(), /text=🟢 OK .*working again/)
      sh('./monitoring.sh', 'check')
      assert.equal(alarms(), 3)
    })

    it('rings once and tells the recovery once when no file can take text, as on a full disk (I-96)', () => {
      // With a file size limit of nothing, a file can be made but no text written into it; the stubs write their log to a pipe
      const look = () =>
        spawnSync(
          'sh',
          ['-c', `{ trap '' XFSZ; ulimit -f 0; sh "$1" check; } 2>&1 | cat`, 'sh', path('./monitoring.sh')],
          {
            env: { ...env, FAKE_LOG: '/dev/stderr' },
            encoding: 'utf8'
          }
        ).stdout
      const sent = (output) => output.split('\n').filter((line) => line.startsWith('curl ') && line.includes('text='))
      setProcesses(ALL_UP.filter((line) => !line.startsWith(`${container('api')}|`)))

      assert.match(sent(look()).join(), /text=🔴 ALARM .*not working: api /)
      assert.deepEqual(sent(look()), [])
      setProcesses(ALL_UP)
      assert.match(sent(look()).join(), /text=🟢 OK .*working again \(was: api /)
      assert.deepEqual(sent(look()), [])
    })

    it('rings for a service that is missing, for one that is unhealthy, and for a website that does not answer', () => {
      setProcesses(
        ALL_UP.filter((line) => !line.startsWith(`${container('redis')}|`)).map((line) =>
          line.replace(`${container('web')}|Up 3 minutes (healthy)`, `${container('web')}|Up 1 minute (unhealthy)`)
        )
      )
      env.FAKE_SITE_DOWN = '1'

      sh('./monitoring.sh', 'check')

      assert.match(log(), /not working: web redis website /)
    })

    it('reads the names of podman-compose too, and does not take a one-off container for its service', () => {
      setProcesses([
        ...ALL_UP.filter((line) => !line.startsWith(`${container('api')}|`)).map((line) =>
          line.replace(/^quaerentor-server-(\w+)-1/, 'quaerentor-server_$1_1')
        ),
        'quaerentor-server-api-run-3f9a1c|Up 2 seconds'
      ])

      sh('./monitoring.sh', 'check')

      assert.match(log(), /not working: api $/m)
    })

    it('does not ring for a service that the owner stopped on purpose', () => {
      setProcesses([])
      writeFileSync(state('stopped'), '')

      assert.equal(sh('./monitoring.sh', 'check').status, 0)
      assert.equal(alarms(), 0)
    })

    it('rings when the last backup is older than 36 hours, and starts the count at the first look', () => {
      writeFileSync(state('backup-last'), `${Math.floor(Date.now() / 1000) - 37 * 3600}\n`)

      sh('./monitoring.sh', 'check')

      assert.match(log(), /not working: backup /)

      rmSync(state('backup-last'))
      forgetTold()
      rmSync(env.FAKE_LOG)
      sh('./monitoring.sh', 'check')

      assert.equal(alarms(), 0)
      assert.ok(existsSync(state('backup-last')))
    })

    it('marks a late backup alone yellow, also when it is still late, and red as soon as a service is down too', () => {
      writeFileSync(state('backup-last'), `${Math.floor(Date.now() / 1000) - 37 * 3600}\n`)

      sh('./monitoring.sh', 'check')
      toldSixHoursAgo()
      sh('./monitoring.sh', 'check')

      assert.match(log(), /text=🟡 ALARM .*not working: backup /)
      assert.match(log(), /text=🟡 STILL NOT WORKING .*: backup /)
      assert.doesNotMatch(log(), /🔴/)

      setProcesses(ALL_UP.filter((line) => !line.startsWith(`${container('api')}|`)))
      sh('./monitoring.sh', 'check')

      assert.match(log(), /text=🔴 ALARM .*not working: api backup /)
    })

    it('tries again at the next look when the alarm did not go', () => {
      setProcesses([])
      env.FAKE_ALARM_FAIL = '1'
      assert.equal(sh('./monitoring.sh', 'check').status, 1)
      delete env.FAKE_ALARM_FAIL

      sh('./monitoring.sh', 'check')

      assert.match(log(), /text=🔴 ALARM/)
    })

    it('rings, and does not die, when the runtime cannot be asked or the release has no list of services', () => {
      env.FAKE_PS = join(folder, 'no-such-file')
      assert.equal(sh('./monitoring.sh', 'check').status, 0)
      assert.match(log(), /not working: runtime /)

      forgetTold()
      rmSync(join(folder, 'releases/r1/services'))
      assert.equal(sh('./monitoring.sh', 'check').status, 0)
      assert.match(log(), /not working: release /)
    })

    it('counts a last backup that is empty or not a number as none', () => {
      for (const content of ['', 'garbage\n']) {
        writeFileSync(state('backup-last'), content)
        forgetTold()
        rmSync(env.FAKE_LOG, { force: true })

        assert.equal(sh('./monitoring.sh', 'check').status, 0)
        assert.match(log(), /not working: backup /)
      }
    })
  })

  describe('the server’s own alarms', () => {
    const DAY = 86400_000
    const texts = () =>
      log()
        .split('\n')
        .filter((line) => line.startsWith('curl ') && line.includes('text='))
        .map((line) => line.slice(line.indexOf('text=') + 5))
    const check = () => {
      const result = sh('./monitoring.sh', 'check')
      assert.equal(result.status, 0, result.stderr)
    }
    const sixHoursAgo = (name) => {
      const then = new Date(Date.now() - 22000_000)
      utimesSync(state(`notice-${name}`), then, then)
    }
    // As openssl writes a date: "Dec  1 00:00:00 2026 GMT"
    const opensslDate = (time) => {
      const [, day, month, year, clock] = new Date(time).toUTCString().match(/, (\d+) (\w+) (\d+) (\S+)/)
      return `${month} ${day.replace(/^0/, ' ')} ${clock} ${year} GMT`
    }
    const certificate = (daysLeft, lifetime = 90) => {
      env.FAKE_NOT_BEFORE = opensslDate(Date.now() + (daysLeft - lifetime) * DAY)
      env.FAKE_NOT_AFTER = opensslDate(Date.now() + daysLeft * DAY)
    }
    const registeredFor = (days) =>
      spawnSync('sh', [path('./monitoring.sh'), 'configure'], {
        env,
        input: `DOMAIN_EXPIRES=${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}\n`,
        encoding: 'utf8'
      })

    beforeEach(() => {
      configure()
      writeFileSync(state('backup-last'), `${Math.floor(Date.now() / 1000)}\n`)
    })

    it('tells a disk over 80% full once in yellow, over 95% in red and again after six hours, and once its end', () => {
      env.FAKE_DISK = '80'
      check()
      assert.deepEqual(texts(), [])

      env.FAKE_DISK = '81'
      check()
      check()
      assert.equal(texts().length, 1)
      assert.match(texts()[0], /^🟡 💽 ALARM .*: the disk is 81% full$/)

      env.FAKE_DISK = '96'
      check()
      check()
      assert.equal(texts().length, 2)
      assert.match(texts()[1], /^🔴 💽 ALARM .*: the disk is 96% full$/)

      sixHoursAgo('disk-red')
      check()
      check()
      assert.equal(texts().length, 3)
      assert.match(texts()[2], /^🔴 💽 STILL .*: the disk is 96% full$/)

      env.FAKE_DISK = '40'
      check()
      check()
      assert.equal(texts().length, 4)
      assert.match(texts()[3], /^🟢 💽 OK .*: the disk is 40% full$/)
      assert.doesNotMatch(log(), /not working/)
    })

    it('does not repeat a yellow one after six hours', () => {
      env.FAKE_DISK = '85'
      check()
      sixHoursAgo('disk-yellow')
      check()

      assert.equal(texts().length, 1)
    })

    it('ends a level of the disk five below its line, not by turns at the line', () => {
      for (const used of ['81', '79', '81', '76']) {
        env.FAKE_DISK = used
        check()
      }
      assert.equal(texts().length, 1)

      env.FAKE_DISK = '75'
      check()
      assert.match(texts()[1], /^🟢 💽 OK /)

      for (const used of ['96', '93', '96', '91']) {
        env.FAKE_DISK = used
        check()
      }
      assert.equal(texts().length, 3)

      env.FAKE_DISK = '90'
      check()
      assert.match(texts()[3], /^🟡 💽 ALARM .*: the disk is 90% full$/)
    })

    it('goes on to the other alarms and the services when it cannot keep what it told', () => {
      env.FAKE_DISK = '96'
      writeFileSync(env.SERVICE_RESTART_MARK, '')
      chmodSync(join(folder, 'state'), 0o500)

      try {
        check()

        assert.equal(texts().length, 2)
        assert.match(log(), /runtime ps /)
      } finally {
        chmodSync(join(folder, 'state'), 0o700)
      }
    })

    it('says nothing of its own, and does not fail, while the alarm is not set', () => {
      rmSync(state('monitoring.env'))
      env.FAKE_DISK = '99'
      writeFileSync(env.SERVICE_RESTART_MARK, '')

      check()

      assert.deepEqual(texts(), [])
    })

    it('reads the dates as the installed openssl writes them', () => {
      const openssl = spawnSync('sh', ['-c', 'command -v openssl'], { encoding: 'utf8' }).stdout.trim()
      const certificateFile = join(folder, 'certificate.pem')
      const made = spawnSync(openssl, [
        ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '10', '-subj', '/CN=example.com'],
        ...['-keyout', join(folder, 'key.pem'), '-out', certificateFile]
      ])
      assert.equal(made.status, 0)
      const stub = (name, script) => writeFileSync(join(folder, 'bin', name), script)
      stub('openssl', `#!/bin/sh\ncase "$1" in s_client) cat "${certificateFile}" ;; *) exec ${openssl} "$@" ;; esac\n`)
      // Half a day before its end, nine and a half days from now
      const date = spawnSync('sh', ['-c', 'command -v date'], { encoding: 'utf8' }).stdout.trim()
      stub('date', `#!/bin/sh\necho $(($(${date} -u +%s) + 820800))\n`)
      chmodSync(join(folder, 'bin/date'), 0o755)

      check()

      assert.match(texts()[0], /^🔴 🌐 ALARM .*certificate of example\.com was not renewed, less than a day is left$/)
    })

    it('leaves the services’ state alone, and comes also while the service is stopped', () => {
      writeFileSync(state('stopped'), '')
      setProcesses([])
      env.FAKE_DISK = '90'

      check()

      assert.equal(texts().length, 1)
      assert.match(texts()[0], /💽/)
      assert.deepEqual(toldFiles(), [])
    })

    for (const [what, daysLeft, lifetime, expected] of [
      ['a certificate with a month left', 30, 90, undefined],
      ['one that should have been renewed days ago', 20, 90, '🟡'],
      ['one with three days left', 2.9, 90, '🔴'],
      ['one that has ended', -1, 90, '🔴'],
      ['a short one with half its life left', 3, 6, undefined],
      ['a short one under a quarter of its life', 1.2, 6, '🟡'],
      ['a short one at its last hours', 0.5, 6, '🔴']
    ]) {
      it(`judges ${what} by the share of its life`, () => {
        certificate(daysLeft, lifetime)

        check()

        if (!expected) return assert.deepEqual(texts(), [])
        assert.equal(texts().length, 1)
        assert.match(
          texts()[0],
          new RegExp(`^${expected} 🌐 ALARM .*certificate of example\\.com was not renewed`, 'u')
        )
      })
    }

    it('says how much is left, and tells once when the certificate is renewed', () => {
      certificate(20.5)
      check()
      assert.match(texts()[0], /days left: 20$/)

      certificate(89)
      check()
      check()

      assert.equal(texts().length, 2)
      assert.match(texts()[1], /^🟢 🌐 OK .*certificate of example\.com is renewed$/)
    })

    it('keeps what it told while the certificate cannot be read, and asks none of a server that stands by', () => {
      certificate(20)
      check()
      delete env.FAKE_NOT_AFTER

      check()

      assert.equal(texts().length, 1)

      writeFileSync(join(folder, 'releases/r1/stack.env'), "SITE_DOMAIN='example.com'\nCADDYFILE='Caddyfile'\n")
      rmSync(env.FAKE_LOG)
      certificate(1)
      check()
      assert.doesNotMatch(log(), /openssl/)
    })

    it('tells the domain 30 days before its date and in red 7 days before, and its renewal once', () => {
      // No setting, nothing told
      check()
      assert.equal(registeredFor(40).status, 0)
      check()
      assert.deepEqual(texts(), [])

      registeredFor(20)
      check()
      check()
      assert.equal(texts().length, 1)
      assert.match(texts()[0], /^🟡 🌐 ALARM .*domain is registered until \d{4}-\d{2}-\d{2}: renew it/)

      registeredFor(6)
      check()
      assert.match(texts()[1], /^🔴 🌐 ALARM /)

      registeredFor(365)
      check()
      check()
      assert.equal(texts().length, 3)
      assert.match(texts()[2], /^🟢 🌐 OK .*domain is registered until /)
    })

    it('counts the days of a date exactly', () => {
      // The date is taken at its start in UTC, so 32 days ahead is more than 30 days and 30 days ahead is not
      registeredFor(32)
      check()
      assert.deepEqual(texts(), [])
      registeredFor(30)
      check()
      assert.equal(texts().length, 1)
    })

    it('refuses a day of the domain that is not written YYYY-MM-DD, and names the line', () => {
      for (const day of ['1.5.2027', '2027-13-01', '2027-05', 'tomorrow']) {
        const result = spawnSync('sh', [path('./monitoring.sh'), 'configure'], {
          env,
          input: `DOMAIN_EXPIRES=${day}\n`,
          encoding: 'utf8'
        })

        assert.equal(result.status, 1, day)
        assert.match(result.stderr, /line numbers: 1/)
        assert.doesNotMatch(readFileSync(state('monitoring.env'), 'utf8'), /DOMAIN_EXPIRES/)
      }
    })

    it('tells once that the updates wait for a restart, and once that they no longer do', () => {
      writeFileSync(env.SERVICE_RESTART_MARK, '')
      check()
      check()
      rmSync(env.SERVICE_RESTART_MARK)
      check()

      assert.equal(texts().length, 2)
      assert.match(texts()[0], /^🟡 🔄 ALARM .*wait for a restart/)
      assert.match(texts()[1], /^🟢 🔄 OK .*no update waits for a restart$/)
    })

    it('tries an alarm that did not go at the next look, and the others all the same', () => {
      env.FAKE_DISK = '90'
      writeFileSync(env.SERVICE_RESTART_MARK, '')
      env.FAKE_ALARM_FAIL = '1'

      const failed = sh('./monitoring.sh', 'check')

      assert.equal(failed.status, 1)
      assert.equal(texts().length, 2)
      assert.doesNotMatch(failed.stderr, /secret-token/)
      assert.equal(existsSync(state('notice-disk-yellow')), false)

      delete env.FAKE_ALARM_FAIL
      check()
      check()

      assert.equal(texts().length, 4)
    })
  })

  describe('the switches of the alarm chat (I-245)', () => {
    const OFF = (...kinds) => JSON.stringify({ off: kinds })
    const copy = () =>
      existsSync(state('alarm-switches')) ? readFileSync(state('alarm-switches'), 'utf8').trim() : null
    const diskAt = (percent) => (env.FAKE_DISK = String(percent))
    const apiDown = () =>
      setProcesses(
        ALL_UP.map((line) =>
          line.startsWith(`${container('api')}|`) ? `${container('api')}|Exited (1) 1 minute ago` : line
        )
      )

    beforeEach(() => {
      configure()
      writeFileSync(state('backup-last'), `${Math.floor(Date.now() / 1000)}\n`)
    })

    it('keeps the answer of the website as its copy, and asks it at every look', () => {
      env.FAKE_SWITCHES = OFF('disk_full')

      sh('./monitoring.sh', 'check')

      assert.equal(copy(), OFF('disk_full'))
      assert.match(log(), /curl --silent --fail --max-time 5 https:\/\/example\.com\/api\/alarm-switches/)
    })

    it('tells nothing of a kind that is off, for each kind of the watch, and the others still', () => {
      env.FAKE_SWITCHES = OFF(
        'disk_full',
        'restart_wanted',
        'certificate_ending',
        'domain_ending',
        'services_down',
        'backup_late'
      )
      diskAt(97)
      writeFileSync(env.SERVICE_RESTART_MARK, '')
      apiDown()
      writeFileSync(state('backup-last'), '1\n')
      env.FAKE_NOT_BEFORE = 'Jan  1 00:00:00 2019 GMT'
      env.FAKE_NOT_AFTER = 'Jan  1 00:00:00 2020 GMT'
      spawnSync('sh', [path('./monitoring.sh'), 'configure'], {
        env,
        input: 'DOMAIN_EXPIRES=2020-01-01\n',
        encoding: 'utf8'
      })

      assert.equal(sh('./monitoring.sh', 'check').status, 0)

      assert.equal(alarms(), 0)
    })

    it('tells a kind that is on though others are off', () => {
      env.FAKE_SWITCHES = OFF('restart_wanted')
      diskAt(97)
      writeFileSync(env.SERVICE_RESTART_MARK, '')

      sh('./monitoring.sh', 'check')

      assert.match(log(), /text=🔴 💽 ALARM .*the disk is 97% full/)
      assert.doesNotMatch(log(), /restart/i)
    })

    it('tells at the next look what goes on when its kind is switched on again, and says no "well again" for one switched off', () => {
      env.FAKE_SWITCHES = OFF('disk_full')
      diskAt(97)
      sh('./monitoring.sh', 'check')
      assert.equal(alarms(), 0)

      env.FAKE_SWITCHES = OFF()
      sh('./monitoring.sh', 'check')
      assert.match(log(), /text=🔴 💽 ALARM .*the disk is 97% full/)
      assert.equal(alarms(), 1)

      // Told, then switched off: its end is not told, and not as a beginning when it comes back
      env.FAKE_SWITCHES = OFF('disk_full')
      diskAt(40)
      sh('./monitoring.sh', 'check')
      assert.equal(alarms(), 1)
    })

    it('keeps the backup apart from the services in one list of what is not working', () => {
      env.FAKE_SWITCHES = OFF('backup_late')
      writeFileSync(state('backup-last'), '1\n')
      apiDown()

      sh('./monitoring.sh', 'check')

      assert.match(log(), /text=🔴 ALARM .*not working: api $/m)
      assert.doesNotMatch(log(), /backup/)

      env.FAKE_SWITCHES = OFF()
      sh('./monitoring.sh', 'check')
      assert.match(log(), /not working: api backup/)
    })

    it('does not tell "working again" when the kind of what was told is switched off', () => {
      apiDown()
      sh('./monitoring.sh', 'check')
      assert.equal(alarms(), 1)

      env.FAKE_SWITCHES = OFF('services_down')
      setProcesses(ALL_UP)
      sh('./monitoring.sh', 'check')

      assert.equal(alarms(), 1)
    })

    it('sends every kind while the website does not answer and there is no copy', () => {
      env.FAKE_SWITCHES_DOWN = '1'
      diskAt(97)

      sh('./monitoring.sh', 'check')

      assert.equal(copy(), null)
      assert.match(log(), /text=🔴 💽 ALARM/)
    })

    it('keeps its last copy while the website does not answer, and obeys it', () => {
      env.FAKE_SWITCHES = OFF('disk_full')
      sh('./monitoring.sh', 'check')
      env.FAKE_SWITCHES_DOWN = '1'
      diskAt(97)

      sh('./monitoring.sh', 'check')

      assert.equal(copy(), OFF('disk_full'))
      assert.equal(alarms(), 0)
    })

    it('sends when the copy is broken, and does not take an answer that is not the list as a copy', () => {
      writeFileSync(state('alarm-switches'), '{"off":["disk_full"\n')
      env.FAKE_SWITCHES_DOWN = '1'
      diskAt(97)

      sh('./monitoring.sh', 'check')

      assert.match(log(), /text=🔴 💽 ALARM/)

      rmSync(state('alarm-switches'))
      delete env.FAKE_SWITCHES_DOWN
      env.FAKE_SWITCHES = '<html>maintenance</html>'
      sh('./monitoring.sh', 'check')
      assert.equal(copy(), null)
    })

    it('does not ask a server that stands by, which has no website of its own to ask', () => {
      writeFileSync(join(folder, 'releases/r1/stack.env'), "SITE_DOMAIN='example.com'\nCADDYFILE='Caddyfile.trial'\n")
      env.FAKE_SWITCHES = OFF('disk_full')
      diskAt(97)

      sh('./monitoring.sh', 'check')

      assert.doesNotMatch(log(), /alarm-switches/)
      assert.match(log(), /text=🔴 💽 ALARM/)
    })

    it('leaves a message of the scripts that has a kind off, and sends the others, by `alarm`', () => {
      env.FAKE_SWITCHES = OFF('deployed')

      const off = sh('./monitoring.sh', 'alarm', 'deployed', '🟢 🚀 DEPLOYED host: x')
      const on = sh('./monitoring.sh', 'alarm', 'deployment_failed', '🔴 DEPLOYMENT FAILED host: x')

      assert.equal(off.status, 0)
      assert.match(off.stdout, /the kind deployed is switched off/)
      assert.equal(on.status, 0)
      assert.equal(alarms(), 1)
    })

    it('does not put the copy under a name the answer chooses: only the shape of the list is kept', () => {
      env.FAKE_SWITCHES = '{"off":["../../etc/passwd"]}'

      sh('./monitoring.sh', 'check')

      assert.equal(copy(), null)
    })
  })

  describe('the rehearsal against real containers', () => {
    // A stack whose containers are healthy at once; the web one is stopped and started, and the website is not found for FAKE_SITE_LOST looks
    const DOCKER = `#!/bin/sh
case "$1" in
  stop) sed 's/^\\(quaerentor-server-web-1\\)|.*/\\1|Exited (0) 1 second ago/' "$FAKE_PS" >"$FAKE_PS.new"; mv "$FAKE_PS.new" "$FAKE_PS" ;;
  start) cp "$FAKE_PS.up" "$FAKE_PS"; : >"$FAKE_PS.restarted" ;;
  ps) case "$*" in *Status*) cat "$FAKE_PS" ;; *) sed 's/|.*//' "$FAKE_PS" ;; esac ;;
esac
`
    const CURL = `#!/bin/sh
case "$*" in
  *--config*) cat >/dev/null ;;
  *)
    [ -e "$FAKE_PS.restarted" ] || exit 0
    echo look >>"$FAKE_PS.looks"
    [ "$(wc -l <"$FAKE_PS.looks")" -gt "$FAKE_SITE_LOST" ] || exit 22 ;;
esac
`
    const rehearse = (extra) => {
      writeFileSync(join(folder, 'bin/docker'), DOCKER)
      writeFileSync(join(folder, 'bin/curl'), CURL)
      chmodSync(join(folder, 'bin/docker'), 0o755)
      const up = ['caddy', 'web', 'api', 'redis', 'runner'].map((name) => `${container(name)}|Up 1 second (healthy)`)
      setProcesses(up)
      writeFileSync(`${env.FAKE_PS}.up`, up.join('\n') + '\n')
      return spawnSync('bash', [path('./watch-rehearsal.sh'), 'docker'], {
        env: { ...env, WATCH_RETRY_SECONDS: '0', ...extra },
        encoding: 'utf8'
      })
    }

    it('asks the watch again while the website is not found yet after the restart', () => {
      const result = rehearse({ FAKE_SITE_LOST: '3' })

      assert.equal(result.status, 0, result.stderr)
      assert.match(result.stdout, /told the stopped web and its return/)
    })

    it('fails when the recovery never comes, and names what the watch saw', () => {
      const result = rehearse({ FAKE_SITE_LOST: '1000000', WATCH_RECOVERY_SECONDS: '2' })

      assert.equal(result.status, 1)
      assert.match(result.stderr, /no message that it works again/)
      assert.match(result.stderr, /the watch last saw: website /)
      assert.match(result.stderr, /text=🔴 ALARM .*not working: website /)
    })
  })

  describe('backup', () => {
    beforeEach(() => configure())

    it('stores an encrypted dump under a name with its time, and leaves nothing on the disk', () => {
      const result = sh('./backup.sh', 'run')

      assert.equal(result.status, 0, result.stderr)
      const [name] = readdirSync(join(folder, 'uploads'))
      assert.match(name, /^quaerentor-\d{8}T\d{6}Z\.dump\.age$/)
      assert.equal(readFileSync(join(folder, 'uploads', name), 'utf8'), 'AGE:PGDMP-rows')
      assert.match(
        log(),
        /s3 cp --endpoint-url https:\/\/ns\.compat\.objectstorage\.eu-frankfurt-1\.oraclecloud\.com --only-show-errors - s3:\/\/backups\/quaerentor-/
      )
      assert.ok(Number(readFileSync(state('backup-last'), 'utf8')) > 0)
      assert.deepEqual(
        readdirSync(join(folder, 'state')).filter((entry) => entry.startsWith('backup.')),
        []
      )
      assert.doesNotMatch(log(), /key-secret|store\.example\.com|u:p@/)
    })

    it('keeps what its containers print out of the runtime’s log, and runs images that are pinned by digest', () => {
      sh('./backup.sh', 'run')

      const runs = log()
        .split('\n')
        .filter((line) => line.startsWith('runtime run'))
      assert.equal(runs.length, 2)
      for (const run of runs) {
        assert.match(run, / --log-driver=none /)
        assert.match(run, /@sha256:[0-9a-f]{64}/)
      }
    })

    for (const [what, variable] of [
      ['a dump that fails', 'FAKE_DUMP_FAIL'],
      ['an upload that fails', 'FAKE_UPLOAD_FAIL']
    ]) {
      it(`tells the alarm chat of ${what}, and does not count it as a backup`, () => {
        env[variable] = '1'

        const result = sh('./backup.sh', 'run')

        assert.equal(result.status, 1)
        assert.match(log(), /text=🟡 BACKUP FAILED/)
        assert.equal(existsSync(state('backup-last')), false)
        assert.deepEqual(
          readdirSync(join(folder, 'state')).filter((entry) => entry.startsWith('backup.')),
          []
        )
      })
    }

    it('refuses to run before it is set', () => {
      rmSync(state('monitoring.env'))

      const result = sh('./backup.sh', 'run')

      assert.equal(result.status, 1)
      assert.match(result.stderr, /BACKUP_ENDPOINT is not set/)
    })

    it('restores a backup with the identity into another database, and refuses the host of the store that runs', () => {
      sh('./backup.sh', 'run')
      const [name] = readdirSync(join(folder, 'uploads'))
      const file = join(folder, name)
      writeFileSync(file, readFileSync(join(folder, 'uploads', name)))
      writeFileSync(join(folder, 'identity'), 'AGE-SECRET-KEY-x\n')

      const refused = sh(
        './backup.sh',
        'restore',
        file,
        join(folder, 'identity'),
        'postgresql://x:y@store.example.com/other'
      )
      assert.equal(refused.status, 1)
      assert.match(refused.stderr, /host of the store that runs/)

      const restored = sh(
        './backup.sh',
        'restore',
        file,
        join(folder, 'identity'),
        'postgresql://x:y@127.0.0.1/scratch'
      )
      assert.equal(restored.status, 0, restored.stderr)
      assert.equal(readFileSync(join(folder, 'uploads/restored'), 'utf8'), 'PGDMP-rows')
      assert.doesNotMatch(
        log()
          .split('\n')
          .filter((line) => line.startsWith('runtime'))
          .join('\n'),
        /x:y@/
      )
    })
  })
})
