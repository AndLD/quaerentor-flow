// The scripts of a server of the service: the forced command of the deployment's key, the age that prepare.sh installs, and what the compose
// file of a server keeps closed.
// What service.sh does with a runtime is rehearsed for real by rehearsal.sh (CI: the job "service deployment").
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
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
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'

const path = (name) => fileURLToPath(new URL(name, import.meta.url))
const COMMIT = 'a'.repeat(40)

describe('ssh-gate.sh of the service', () => {
  let clone

  before(() => {
    clone = mkdtempSync(join(tmpdir(), 'gate-'))
    mkdirSync(join(clone, 'deploy/service/server'), { recursive: true })
    const script = join(clone, 'deploy/service/server/service.sh')
    writeFileSync(script, '#!/bin/sh\necho "ran: $*"\n')
    chmodSync(script, 0o755)
  })

  after(() => rmSync(clone, { recursive: true, force: true }))

  const gate = (command) =>
    spawnSync('sh', [path('./ssh-gate.sh')], {
      env: { PATH: process.env.PATH, SERVICE_CLONE: clone, SSH_ORIGINAL_COMMAND: command },
      encoding: 'utf8'
    })

  for (const command of [
    `service.sh deploy ${COMMIT}`,
    `service.sh deploy ${COMMIT} --standby`,
    'service.sh rollback',
    'service.sh status'
  ]) {
    it(`admits ${command.replace(COMMIT, '<commit>')}`, () => {
      assert.equal(gate(command).stdout, `ran: ${command.slice('service.sh '.length)}\n`)
    })
  }

  for (const command of [
    '',
    'sh',
    'service.sh account admit a@example.com',
    'service.sh logs',
    'service.sh deploy main',
    `service.sh deploy ${COMMIT};id`,
    `service.sh deploy ${COMMIT} --standby x`,
    `service.sh deploy ${COMMIT} --other`,
    'service.sh rollback now',
    'update.sh'
  ]) {
    it(`refuses ${JSON.stringify(command.replace(COMMIT, '<commit>'))}`, () => {
      const result = gate(command)
      assert.equal(result.status, 1)
      assert.doesNotMatch(result.stdout, /ran:/)
    })
  }
})

// What prepare.sh does to the system is stood in for; only what it downloads and installs is looked at. PREPARE_BIN stands for /usr/local/bin.
const SYSTEM_STUBS = {
  sudo: '#!/bin/sh\ncase "$*" in *"/opt/quaerentor"*) exit 0 ;; esac\nexec env "$@"\n',
  tee: '#!/bin/sh\ncat >/dev/null\n',
  ...Object.fromEntries(
    ['apt-get', 'sysctl', 'loginctl', 'systemctl', 'git', 'podman'].map((name) => [
      name,
      `#!/bin/sh\necho "${name} $*" >>"$FAKE_LOG"\n`
    ])
  )
}

const writeScripts = (folder, scripts) => {
  mkdirSync(folder, { recursive: true })
  for (const [name, script] of Object.entries(scripts)) {
    writeFileSync(join(folder, name), script)
    chmodSync(join(folder, name), 0o755)
  }
}

const prepare = (env) =>
  spawnSync('sh', [path('./prepare.sh'), 'https://example.com/repo.git', 'main', 'ssh-ed25519 AAAA test'], {
    env,
    encoding: 'utf8'
  })

const prepareEnv = (folder, stubs) => {
  writeScripts(join(folder, 'bin'), { ...SYSTEM_STUBS, ...stubs })
  mkdirSync(join(folder, 'installed'))
  return {
    PATH: `${join(folder, 'bin')}:${process.env.PATH}`,
    HOME: join(folder, 'home'),
    PREPARE_BIN: join(folder, 'installed'),
    FAKE_LOG: join(folder, 'log')
  }
}

const unitPath = (env, unit = 'backup') =>
  /^Environment=PATH=(.*)$/m.exec(
    readFileSync(join(env.HOME, `.config/systemd/user/quaerentor-${unit}.service`), 'utf8')
  )[1]

describe('the age that prepare.sh installs', () => {
  const SUMS = {
    x86_64: ['amd64', '63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd'],
    aarch64: ['arm64', '2d6f8a8c3eb30f365103993601a71fce71e57eeccf6a4c43c42192f899eab436']
  }
  // curl "downloads" an archive of two scripts that name the pinned version
  const CURL = `#!/bin/sh
echo "curl $*" >>"$FAKE_LOG"
while [ $# -gt 0 ]; do [ "$1" != -o ] || cp "$FAKE_ARCHIVE" "$2"; shift; done
`
  const SHA256SUM = '#!/bin/sh\necho "sha256sum $(cat)" >>"$FAKE_LOG"\n'
  let folder
  let env

  const stand = (stubs, arch) => {
    env = prepareEnv(folder, { curl: CURL, uname: `#!/bin/sh\necho ${arch}\n`, ...stubs })
    env.FAKE_ARCHIVE = join(folder, 'age.tar.gz')
    writeScripts(join(folder, 'archive/age'), {
      age: '#!/bin/sh\necho v1.4.0\n',
      'age-keygen': '#!/bin/sh\necho v1.4.0\n'
    })
    execFileSync('tar', ['-czf', env.FAKE_ARCHIVE, '-C', join(folder, 'archive'), 'age'])
  }
  const calls = (name) =>
    existsSync(env.FAKE_LOG)
      ? readFileSync(env.FAKE_LOG, 'utf8')
          .split('\n')
          .filter((line) => line.startsWith(`${name} `))
      : []

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'prepare-'))
  })

  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  for (const [machine, [arch, sum]] of Object.entries(SUMS)) {
    it(`takes the release of ${arch} and holds it to its SHA-256`, () => {
      stand({ sha256sum: SHA256SUM }, machine)

      const result = prepare(env)

      assert.equal(result.status, 0, result.stderr)
      assert.match(
        calls('curl')[0],
        new RegExp(
          `https://github\\.com/FiloSottile/age/releases/download/v1\\.4\\.0/age-v1\\.4\\.0-linux-${arch}\\.tar\\.gz$`
        )
      )
      assert.match(calls('sha256sum')[0], new RegExp(`^sha256sum ${sum}  /.*/age\\.tar\\.gz$`))
      assert.deepEqual(readdirSync(env.PREPARE_BIN).sort(), ['age', 'age-keygen'])
      assert.ok(!calls('apt-get').some((line) => / age( |$)/.test(line)))
    })
  }

  it('downloads nothing on a second run', () => {
    stand({ sha256sum: SHA256SUM }, 'x86_64')

    assert.equal(prepare(env).status, 0)
    const second = prepare(env)

    assert.equal(second.status, 0, second.stderr)
    assert.equal(calls('curl').length, 1)
  })

  it('installs nothing of a download with a wrong sum, and leaves none of it on the disk', () => {
    stand({}, 'x86_64')

    const result = prepare(env)

    assert.equal(result.status, 1)
    assert.match(result.stderr, /not the pinned file/)
    assert.deepEqual(readdirSync(env.PREPARE_BIN), [])
    const [, downloaded] = / -o (\S+) /.exec(calls('curl')[0])
    assert.equal(existsSync(downloaded), false)
    assert.equal(existsSync(join(env.HOME, '.config/systemd')), false)
  })

  it('stops before anything on a machine it has no sum for', () => {
    stand({}, 'riscv64')

    const result = prepare(env)

    assert.equal(result.status, 2)
    assert.equal(existsSync(env.FAKE_LOG), false)
  })

  it('has the timers look for it before the folder of Ubuntu’s age', () => {
    stand({ sha256sum: SHA256SUM }, 'x86_64')

    assert.equal(prepare(env).status, 0)

    for (const unit of ['backup', 'monitor']) {
      const folders = unitPath(env, unit).split(':')
      assert.equal(folders[0], env.PREPARE_BIN, unit)
      assert.ok(folders.includes('/usr/bin'), unit)
    }
  })
})

// The real release, from the network: its binaries are of Linux only, so elsewhere this one is skipped (CI runs it)
describe('a backup to a post-quantum key', { skip: process.platform !== 'linux' && 'needs Linux' }, () => {
  let folder

  before(() => {
    folder = mkdtempSync(join(tmpdir(), 'age-'))
  })

  after(() => rmSync(folder, { recursive: true, force: true }))

  it('is made by the installed version as the backup timer finds it, and opened again', () => {
    const env = prepareEnv(folder, {})
    const prepared = prepare(env)
    assert.equal(prepared.status, 0, prepared.stderr)
    // The installed version is known by what it says of itself: a second run that cannot download still succeeds
    writeScripts(join(folder, 'bin'), { curl: '#!/bin/sh\nexit 1\n' })
    const again = prepare(env)
    assert.equal(again.status, 0, again.stderr)

    const identity = join(folder, 'identity')
    execFileSync(join(env.PREPARE_BIN, 'age-keygen'), ['-o', identity], { stdio: 'ignore' })
    const [, recipient] = /public key: (age1pq1\S+)/.exec(readFileSync(identity, 'utf8'))

    const root = join(folder, 'root')
    mkdirSync(join(root, 'state'), { recursive: true })
    mkdirSync(join(root, 'releases/r1'), { recursive: true })
    writeFileSync(join(root, 'state/current'), 'r1\n')
    writeFileSync(join(root, 'releases/r1/api.env'), "DIRECT_DATABASE_URL='postgresql://u:p@store.example.com/db'\n")
    const names = ['ENDPOINT', 'REGION', 'BUCKET', 'ACCESS_KEY_ID', 'SECRET_ACCESS_KEY']
    writeFileSync(
      join(root, 'state/monitoring.env'),
      `${names.map((name) => `BACKUP_${name}=x`).join('\n')}\nBACKUP_AGE_RECIPIENT=${recipient}\n`
    )
    // The dump, the upload and the restore of the containers; age itself is the installed one
    writeScripts(join(folder, 'runtime'), {
      runtime: `#!/bin/sh
case "$*" in
  *pg_dump*) printf 'PGDMP-rows' ;;
  *pg_restore*) cat >"${join(folder, 'restored')}" ;;
  *) cat >"${join(folder, 'stored')}" ;;
esac
`
    })
    const run = (...args) =>
      spawnSync('sh', [path('./backup.sh'), ...args], {
        env: { PATH: `${join(folder, 'runtime')}:${unitPath(env)}`, SERVICE_ROOT: root, SERVICE_RUNTIME: 'runtime' },
        encoding: 'utf8'
      })

    const stored = run('run')
    assert.equal(stored.status, 0, stored.stderr)
    assert.match(readFileSync(join(folder, 'stored'), 'latin1'), /^age-encryption\.org\/v1\n-> mlkem768x25519 /)

    const restored = run('restore', join(folder, 'stored'), identity, 'postgresql://x:y@127.0.0.1/scratch')
    assert.equal(restored.status, 0, restored.stderr)
    assert.equal(readFileSync(join(folder, 'restored'), 'utf8'), 'PGDMP-rows')
  })
})

describe('the compose file of a server', () => {
  const env = {
    API_IMAGE: 'a',
    RUNNER_IMAGE: 'r',
    WEB_IMAGE: 'w',
    SITE_DOMAIN: 'example.com',
    CADDYFILE: 'Caddyfile.server',
    REDIS_PASSWORD: 'p'
  }
  let folder
  let services

  before(() => {
    folder = mkdtempSync(join(tmpdir(), 'release-'))
    for (const name of ['api', 'runner', 'web']) writeFileSync(join(folder, `${name}.env`), '')
    const config = execFileSync(
      'docker',
      ['compose', '-f', path('../compose.server.yaml'), '--project-directory', folder, 'config', '--format', 'json'],
      { env: { ...process.env, ...env } }
    )
    services = Object.entries(JSON.parse(config.toString()).services)
  })

  after(() => rmSync(folder, { recursive: true, force: true }))

  const serviceOf = (name) => Object.fromEntries(services)[name]

  it('puts the proxy alone on the host network, which publishes nothing, so that it sees the visitor’s address (I-214)', () => {
    assert.deepEqual(
      services.filter(([, service]) => service.network_mode === 'host').map(([name]) => name),
      ['caddy']
    )
    assert.equal(serviceOf('caddy').ports, undefined)
  })

  it('publishes the API and the web app on the loopback alone, and nothing else', () => {
    const published = services.filter(([, service]) => service.ports?.length)

    assert.deepEqual(
      published.map(([name]) => name),
      ['api', 'web']
    )
    assert.deepEqual(serviceOf('api').ports, [
      { mode: 'ingress', host_ip: '127.0.0.1', target: 3001, published: '3001', protocol: 'tcp' }
    ])
    assert.deepEqual(serviceOf('web').ports, [
      { mode: 'ingress', host_ip: '127.0.0.1', target: 3000, published: '3000', protocol: 'tcp' }
    ])
  })

  it('has the proxy reach the API and the web app by those loopback ports', () => {
    assert.equal(serviceOf('caddy').environment.API_UPSTREAM, '127.0.0.1:3001')
    assert.equal(serviceOf('caddy').environment.WEB_UPSTREAM, '127.0.0.1:3000')
  })

  it('has the proxy listen on every address unless a release says one, and reads the two names of the release before (I-214)', () => {
    const bindOf = (lines) => {
      const stack = join(folder, 'stack.env')
      writeFileSync(stack, lines.join('\n'))
      const config = execFileSync(
        'docker',
        [
          'compose',
          '-f',
          path('../compose.server.yaml'),
          '--project-directory',
          folder,
          '--env-file',
          stack,
          'config',
          '--format',
          'json'
        ],
        { env: { ...process.env, ...env, HTTPS_BIND: undefined, CADDY_BIND: undefined } }
      )
      return JSON.parse(config.toString()).services.caddy.environment.CADDY_BIND
    }

    assert.equal(bindOf([]), '')
    assert.equal(bindOf(["CADDY_BIND=''"]), '')
    assert.equal(bindOf(["CADDY_BIND='127.0.0.1 [::1]'"]), '127.0.0.1 [::1]')
    // The first deployment of a release is made by the script of the release before, which wrote these two
    assert.equal(bindOf(["HTTP_BIND='0.0.0.0'", "HTTPS_BIND='0.0.0.0'"]), '0.0.0.0')
    assert.equal(bindOf(["HTTP_BIND='127.0.0.1'", "HTTPS_BIND='127.0.0.1'"]), '127.0.0.1')
  })

  it('gives every service a health check, a memory limit and a restart', () => {
    assert.equal(services.length, 5)
    for (const [name, service] of services) {
      assert.ok(service.healthcheck?.test, name)
      assert.ok(Number(service.mem_limit) > 0, name)
      assert.equal(service.restart, 'unless-stopped', name)
    }
  })

  describe('the fetching server of 0.2.15 (record 0015, 28.4)', () => {
    let withProfile

    before(() => {
      const config = execFileSync(
        'docker',
        [
          'compose',
          '-f',
          path('../compose.server.yaml'),
          '--project-directory',
          folder,
          '--profile',
          'fetcher',
          'config',
          '--format',
          'json'
        ],
        { env: { ...process.env, ...env } }
      )
      withProfile = JSON.parse(config.toString()).services
    })

    it('is no service of the file with its profile off: the five services are the ones of 0.2.14, and nothing new is pulled, started or listening', () => {
      assert.deepEqual(services.map(([name]) => name).sort(), ['api', 'caddy', 'redis', 'runner', 'web'])
    })

    it('is the runner’s image with its own command, on the private network, with no port and no network of the host', () => {
      const { fetcher } = withProfile

      assert.equal(fetcher.image, 'r')
      assert.deepEqual(fetcher.command, ['node', 'apps/runner/dist/fetcher-main.js'])
      assert.equal(fetcher.ports, undefined)
      assert.equal(fetcher.network_mode, undefined)
      assert.equal(fetcher.depends_on, undefined)
      assert.deepEqual(Object.keys(fetcher.environment), ['FETCHER_PORT'])
    })

    it('has a health check, a memory limit and a restart', () => {
      const { fetcher } = withProfile

      assert.ok(fetcher.healthcheck.test)
      assert.ok(Number(fetcher.mem_limit) > 0)
      assert.equal(fetcher.restart, 'unless-stopped')
    })
  })
})
