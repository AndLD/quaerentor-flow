// Tests of the scripts that prepare the VM, deploy to it and hold the process (prepare-vm.sh, prepare-vm-remote.sh, update.sh, hold.sh, ssh-gate.sh) and of the Podman unit, with every
// command that would reach the VM, the package manager or a container runtime stubbed: nothing leaves the machine. Run: npm run test:deploy
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const path = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url))
const PREPARE = path('prepare-vm.sh')
const REMOTE = path('prepare-vm-remote.sh')
const UPDATE = path('update.sh')
const HOLD = path('hold.sh')
const GATE = path('ssh-gate.sh')
const UNIT = path('news-bot.container')
const COMPOSE = path('compose.yaml')

/** Special answers of some stubs; every stub appends "<name> <arguments>" to the file `calls`. */
const RUNTIME_ANSWER = `case " $* " in
  *" info "*) echo true ;;
  *" login "*) cat > "$STUBS/login-stdin" ;;
  *" logs "*) [ -z "\${STARTED:-}" ] || echo '{"level":30,"msg":"started"}' ;;
  *" image inspect "*) [ -n "\${IMAGE_EXISTS:-}" ] || exit 1 ;;
  *" pull "*) [ -z "\${PULL_FAILS:-}" ] || exit 1 ;;
esac`
const ANSWERS = {
  ssh: 'cat > "$STUBS/stdin"',
  swapon: '[ -z "${SWAP_ACTIVE:-}" ] || echo "$SWAP_ACTIVE"',
  dpkg: '[ "$1" != -s ] || exit 1\necho amd64',
  podman: RUNTIME_ANSWER,
  docker: RUNTIME_ANSWER,
  systemctl: '[ "$2" != is-active ] || echo inactive',
  git: `case "$1" in log | hash-object) [ -z "\${REAL_GIT:-}" ] || exec "$REAL_GIT" "$@" ;; esac
case "$1 \${2:-}" in
  "remote get-url") echo "\${REMOTE_URL:-https://github.com/AndLD/News-Bot.git}" ;;
  "rev-parse HEAD") echo ${'a'.repeat(40)} ;;
  "rev-parse origin/main") echo ${'b'.repeat(40)} ;;
  "rev-parse origin/develop") echo ${'d'.repeat(40)} ;;
  "show-ref --verify") case "$4" in refs/remotes/origin/main | refs/remotes/origin/develop) ;; *) exit 1 ;; esac ;;
  "merge --ff-only") [ -z "\${FF_FAILS:-}" ] || { echo "fatal: Not possible to fast-forward, aborting." >&2; exit 128; } ;;
esac`
}
const STUBBED = ['ssh', 'sudo', 'swapon', 'systemctl', 'git', 'podman', 'docker', 'dpkg']
/** flock records its call in the file `locks`, fails `-n` while LOCK_BUSY is set, and runs the command it was given. */
const FLOCK = `#!/bin/sh
echo "flock $*" >> "$STUBS/locks"
[ "$1" != -n ] || [ -z "\${LOCK_BUSY:-}" ] || exit 1
while [ $# -gt 0 ]; do case "$1" in -*) shift ;; *) break ;; esac; done
shift
exec "$@"
`

/** A folder of stubs, a home folder for the user of the VM, and a run of a script with them. */
function sandbox() {
  const stubs = mkdtempSync(join(tmpdir(), 'vm-stubs-'))
  const home = mkdtempSync(join(tmpdir(), 'vm-home-'))
  for (const name of STUBBED) {
    writeFileSync(join(stubs, name), `#!/bin/sh\necho "${name} $*" >> "$STUBS/calls"\n${ANSWERS[name] ?? ''}\n`)
    chmodSync(join(stubs, name), 0o755)
  }
  writeFileSync(join(stubs, 'flock'), FLOCK)
  chmodSync(join(stubs, 'flock'), 0o755)
  const run = (script, args = [], env = {}, input = undefined) => {
    const base = { ...process.env }
    delete base.NEWS_BOT_RUNTIME
    const result = spawnSync('sh', [script, ...args], {
      env: {
        ...base,
        PATH: `${stubs}:${process.env.PATH}`,
        HOME: home,
        USER: 'ubuntu',
        STUBS: stubs,
        NEWS_BOT_HOLD: join(home, 'hold'),
        NEWS_BOT_CONFIG_DIR: join(home, 'no-config'),
        ...env
      },
      encoding: 'utf8',
      input
    })
    const lines = (file) =>
      existsSync(join(stubs, file)) ? readFileSync(join(stubs, file), 'utf8').trim().split('\n') : []
    return { ...result, calls: lines('calls'), locks: lines('locks') }
  }
  return { stubs, home, run, hold: join(home, 'hold') }
}

/** The clone of the repository on the VM, as deploy/prepare-vm-remote.sh finds it after `git clone`. */
function fakeClone(home) {
  mkdirSync(join(home, 'news-bot', '.git'), { recursive: true })
  mkdirSync(join(home, 'news-bot', 'deploy'), { recursive: true })
  writeFileSync(join(home, 'news-bot', 'deploy', 'news-bot.container'), readFileSync(UNIT))
}

describe('prepare-vm.sh', () => {
  it('is valid shell, and so is the part that runs on the VM', () => {
    assert.equal(spawnSync('sh', ['-n', PREPARE]).status, 0)
    assert.equal(spawnSync('sh', ['-n', REMOTE]).status, 0)
  })

  it('sends the steps of the VM over ssh with the key and the address, for Podman by default', () => {
    const { stubs, run } = sandbox()
    const result = run(PREPARE, ['1.2.3.4', '/key'])
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.calls[0], /^ssh -i \/key .*ubuntu@1\.2\.3\.4 .*RUNTIME='podman'/)
    assert.equal(readFileSync(join(stubs, 'stdin'), 'utf8'), readFileSync(REMOTE, 'utf8'))
  })

  it('chooses Docker by the option or by the variable', () => {
    const byOption = sandbox().run(PREPARE, ['--runtime', 'docker', '1.2.3.4'])
    assert.equal(byOption.status, 0, byOption.stderr)
    assert.match(byOption.calls[0], /RUNTIME='docker'/)
    const byVariable = sandbox().run(PREPARE, ['1.2.3.4'], { NEWS_BOT_RUNTIME: 'docker' })
    assert.match(byVariable.calls[0], /RUNTIME='docker'/)
  })

  it('refuses an unknown runtime before it connects', () => {
    const result = sandbox().run(PREPARE, ['--runtime', 'lxc', '1.2.3.4'])
    assert.equal(result.status, 2)
    assert.match(result.stderr, /unknown runtime 'lxc'/)
    assert.deepEqual(result.calls, [])
  })
})

describe('prepare-vm-remote.sh', () => {
  const prepare = (env, setup = () => {}) => {
    const box = sandbox()
    fakeClone(box.home)
    setup(box)
    const swap = join(box.home, 'swapfile')
    return {
      ...box,
      swap,
      result: box.run(REMOTE, [], { REPO: 'https://example.invalid/news-bot.git', SWAP_FILE: swap, ...env })
    }
  }

  it('installs rootless Podman, turns lingering on and installs the unit', () => {
    const { home, result } = prepare({ RUNTIME: 'podman' })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('sudo apt-get -y -qq install podman uidmap slirp4netns dbus-user-session'))
    assert.ok(result.calls.includes('sudo loginctl enable-linger ubuntu'))
    assert.ok(result.calls.includes('systemctl --user daemon-reload'))
    assert.equal(
      readFileSync(join(home, '.config/containers/systemd/news-bot.container'), 'utf8'),
      readFileSync(UNIT, 'utf8')
    )
    assert.equal(readFileSync(join(home, '.config/news-bot/runtime'), 'utf8'), 'podman\n')
    assert.ok(result.calls.some((call) => call.startsWith('podman info')))
    assert.ok(!result.calls.some((call) => /docker/.test(call)))
    assert.match(result.stdout, /prepared: rootless Podman works/)
  })

  it('installs Docker from its repository as the alternative', () => {
    const { home, result } = prepare({ RUNTIME: 'docker' })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.some((call) => /^sudo apt-get .*install docker-ce .*docker-compose-plugin$/.test(call)))
    assert.ok(result.calls.includes('sudo systemctl enable --now docker'))
    assert.ok(result.calls.includes('sudo docker run --rm hello-world'))
    assert.equal(readFileSync(join(home, '.config/news-bot/runtime'), 'utf8'), 'docker\n')
    assert.ok(!result.calls.some((call) => /podman|linger/.test(call)))
    assert.ok(!existsSync(join(home, '.config/containers/systemd/news-bot.container')))
  })

  it('creates and turns on a swap file when the VM has none', () => {
    const { swap, result } = prepare({ RUNTIME: 'podman' })
    assert.equal(result.status, 0, result.stderr)
    const swapCalls = result.calls.filter((call) => /fallocate|mkswap|swapon|fstab/.test(call))
    assert.deepEqual(swapCalls, [
      'swapon --show=NAME --noheadings',
      `sudo fallocate -l 2G ${swap}`,
      `sudo mkswap ${swap}`,
      `sudo swapon ${swap}`,
      'sudo tee -a /etc/fstab'
    ])
  })

  it('turns on an existing swap file without creating it again, and leaves an active swap alone', () => {
    const existing = prepare({ RUNTIME: 'podman' }, ({ home }) => writeFileSync(join(home, 'swapfile'), ''))
    assert.ok(!existing.result.calls.some((call) => /fallocate|mkswap/.test(call)))
    assert.ok(existing.result.calls.includes(`sudo swapon ${existing.swap}`))
    const active = prepare({ RUNTIME: 'podman', SWAP_ACTIVE: '/swapfile' })
    assert.equal(active.result.status, 0, active.result.stderr)
    assert.ok(!active.result.calls.some((call) => /fallocate|mkswap|sudo swapon|fstab/.test(call)))
  })

  it('refuses an unknown runtime before it changes anything', () => {
    const { result } = prepare({ RUNTIME: 'lxc' })
    assert.equal(result.status, 2)
    assert.deepEqual(result.calls, [])
  })
})

describe('update.sh', () => {
  it('is valid shell', () => {
    assert.equal(spawnSync('sh', ['-n', UPDATE]).status, 0)
  })

  it('with Podman by default: installs the unit, builds the image and restarts the service', () => {
    const { home, run } = sandbox()
    const result = run(UPDATE, ['v0.2.0'])
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls, [
      'git fetch --tags origin',
      'git checkout v0.2.0',
      'git show-ref --verify --quiet refs/remotes/origin/v0.2.0',
      'systemctl --user daemon-reload',
      'podman build -t news-bot:local .',
      'systemctl --user restart news-bot',
      'podman image prune -f',
      'podman ps --all --filter name=news-bot'
    ])
    assert.equal(
      readFileSync(join(home, '.config/containers/systemd/news-bot.container'), 'utf8'),
      readFileSync(UNIT, 'utf8')
    )
  })

  it('with no tag, deploys the tip of main', () => {
    const result = sandbox().run(UPDATE)
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls.slice(0, 4), [
      'git fetch --tags origin',
      'git checkout main',
      'git show-ref --verify --quiet refs/remotes/origin/main',
      'git merge --ff-only origin/main'
    ])
  })

  it("with a branch whose local copy is behind origin, builds origin's commit: the branch is fast-forwarded first (I-7)", () => {
    const result = sandbox().run(UPDATE, ['develop'])
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls.slice(0, 4), [
      'git fetch --tags origin',
      'git checkout develop',
      'git show-ref --verify --quiet refs/remotes/origin/develop',
      'git merge --ff-only origin/develop'
    ])
    assert.ok(
      result.calls.indexOf('git merge --ff-only origin/develop') <
        result.calls.indexOf('podman build -t news-bot:local .')
    )
  })

  it("fails before it builds when the branch cannot be fast-forwarded to origin's (I-7)", () => {
    const result = sandbox().run(UPDATE, ['develop'], { FF_FAILS: '1' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /Not possible to fast-forward/)
    assert.ok(!result.calls.some((call) => /podman build|systemctl --user restart/.test(call)))
  })

  it('builds a tag as it is, without a merge', () => {
    const result = sandbox().run(UPDATE, ['v0.2.0'])
    assert.equal(result.status, 0, result.stderr)
    assert.ok(!result.calls.some((call) => call.startsWith('git merge')))
  })

  it('uses the runtime recorded by prepare-vm.sh, and the variable and the option before it', () => {
    const recorded = sandbox()
    mkdirSync(join(recorded.home, '.config/news-bot'), { recursive: true })
    writeFileSync(join(recorded.home, '.config/news-bot/runtime'), 'docker\n')
    const result = recorded.run(UPDATE, ['v0.2.0'])
    assert.equal(result.status, 0, result.stderr)
    assert.deepEqual(result.calls.slice(3), [
      'docker compose -f deploy/compose.yaml up -d --build',
      'docker image prune -f',
      'docker compose -f deploy/compose.yaml ps'
    ])
    assert.ok(recorded.run(UPDATE, ['--runtime', 'podman'], {}).calls.some((call) => call.startsWith('podman build')))
    const byVariable = sandbox().run(UPDATE, [], { NEWS_BOT_RUNTIME: 'docker' })
    assert.ok(byVariable.calls.some((call) => call.startsWith('docker compose')))
  })

  it('with Podman, updates a held process but does not start it, and says so', () => {
    const { home, hold, run } = sandbox()
    writeFileSync(hold, '2026-12-03 10:00 UTC\n')
    const result = run(UPDATE, ['v0.2.0'], { NEWS_BOT_HOLD: hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('podman build -t news-bot:local .'))
    assert.ok(existsSync(join(home, '.config/containers/systemd/news-bot.container')))
    assert.ok(!result.calls.some((call) => /systemctl --user (re)?start/.test(call)))
    assert.match(result.stdout, /news-bot is held .*not started/)
  })

  it('with Docker, builds the image of a held process but does not start it', () => {
    const { hold, run } = sandbox()
    writeFileSync(hold, '')
    const result = run(UPDATE, ['--runtime', 'docker', 'v0.2.0'], { NEWS_BOT_HOLD: hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('docker compose -f deploy/compose.yaml build'))
    assert.ok(!result.calls.some((call) => / up /.test(call)))
    assert.match(result.stdout, /news-bot is held .*not started/)
  })

  it('refuses an unknown runtime before it changes anything', () => {
    const result = sandbox().run(UPDATE, ['--runtime', 'lxc'])
    assert.equal(result.status, 2)
    assert.deepEqual(result.calls, [])
  })
})

describe('update.sh --pull (the workflow Deploy)', () => {
  const COMMIT = 'c'.repeat(40)
  const IMAGE = `ghcr.io/andld/news-bot:${COMMIT}`
  const ENV_TEXT = 'PUBLISHER_BOT_TOKEN=value-of-token\nLOG_LEVEL=info\n'
  const INPUT = `octocat\nregistry-token-value\n${ENV_TEXT}`

  /** A sandbox whose environment file is in the home folder, and a run of update.sh --pull in it. */
  function deployment(env = {}, input = INPUT, args = [COMMIT]) {
    const box = sandbox()
    const envFile = join(box.home, 'news-bot.env')
    const vars = { NEWS_BOT_ENV_FILE: envFile, NEWS_BOT_HEALTH_SECONDS: '0', NEWS_BOT_HEALTH_INTERVAL: '0', ...env }
    return { ...box, envFile, deploy: () => box.run(UPDATE, ['--pull', ...args], vars, input) }
  }

  it("pulls the commit's image with the token on standard input, writes the environment file, restarts the service and checks its start", () => {
    const { stubs, home, envFile, deploy } = deployment({ STARTED: '1', IMAGE_EXISTS: '1' })
    const result = deploy()
    assert.equal(result.status, 0, result.stderr)
    const calls = result.calls.map((call) => call.replace(/ \S*\/auth\.json/g, ' <auth>'))
    assert.deepEqual(calls, [
      'git fetch --quiet origin',
      `git show-ref --verify --quiet refs/remotes/origin/${COMMIT}`,
      'git remote get-url origin',
      'git rev-parse HEAD',
      'podman login --authfile <auth> --username octocat --password-stdin ghcr.io',
      `podman pull --quiet --authfile <auth> ${IMAGE}`,
      `git checkout --quiet --detach ${COMMIT}`,
      'systemctl --user daemon-reload',
      'podman image inspect news-bot:local',
      'podman tag news-bot:local news-bot:previous',
      `podman tag ${IMAGE} news-bot:local`,
      `podman rmi ${IMAGE}`,
      'systemctl --user restart news-bot',
      calls.find((call) => call.startsWith('podman logs --since ')),
      'podman image prune -f',
      'podman ps --all --filter name=news-bot'
    ])
    assert.match(calls[13], /^podman logs --since \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ news-bot$/)
    assert.equal(readFileSync(join(stubs, 'login-stdin'), 'utf8'), 'registry-token-value\n')
    assert.ok(!result.calls.some((call) => call.includes('registry-token-value')), 'the token is never an argument')
    assert.equal(readFileSync(envFile, 'utf8'), ENV_TEXT)
    assert.equal(statSync(envFile).mode & 0o777, 0o600)
    assert.ok(existsSync(join(home, '.config/containers/systemd/news-bot.container')))
    assert.match(result.stdout, new RegExp(`news-bot ${COMMIT} started`))
    assert.doesNotMatch(result.stdout + result.stderr, /value-of-|registry-token-value/)
  })

  it('keeps the previous environment file beside the new one', () => {
    const { envFile, deploy } = deployment({ STARTED: '1', IMAGE_EXISTS: '1' })
    writeFileSync(envFile, 'OLD=1\n', { mode: 0o600 })
    assert.equal(deploy().status, 0)
    assert.equal(readFileSync(`${envFile}.previous`, 'utf8'), 'OLD=1\n')
    assert.equal(readFileSync(envFile, 'utf8'), ENV_TEXT)
  })

  it('with no commit, deploys the tip of main', () => {
    const result = deployment({ STARTED: '1' }, INPUT, []).deploy()
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('git rev-parse origin/main'))
    assert.ok(result.calls.includes(`git checkout --quiet --detach ${'b'.repeat(40)}`))
  })

  it("with a branch, deploys origin's commit of it, never the clone's local branch (I-7)", () => {
    const remote = 'd'.repeat(40)
    const result = deployment({ STARTED: '1' }, INPUT, ['develop']).deploy()
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes('git rev-parse origin/develop'))
    assert.ok(
      result.calls.some(
        (call) => /^podman pull --quiet --authfile \S+ /.test(call) && call.endsWith(`ghcr.io/andld/news-bot:${remote}`)
      )
    )
    assert.ok(result.calls.includes(`git checkout --quiet --detach ${remote}`))
  })

  for (const url of ['https://github.com/AndLD/quaerentor-flow.git', 'git@github.com:AndLD/quaerentor-flow.git']) {
    it(`pulls the owner's news-bot image whatever the repository is called, here ${url} (I-40)`, () => {
      const result = deployment({ STARTED: '1', REMOTE_URL: url }).deploy()
      assert.equal(result.status, 0, result.stderr)
      assert.ok(
        result.calls.some((call) => /^podman pull --quiet --authfile \S+ /.test(call) && call.endsWith(` ${IMAGE}`)),
        result.calls.join('\n')
      )
    })
  }

  it("installs a held process's version and environment file but does not start it, and says so", () => {
    const { hold, envFile, deploy } = deployment({ STARTED: '1', IMAGE_EXISTS: '1' })
    writeFileSync(hold, '2026-12-03 10:00 UTC\n')
    const result = deploy()
    assert.equal(result.status, 0, result.stderr)
    assert.ok(result.calls.includes(`podman tag ${IMAGE} news-bot:local`))
    assert.ok(!result.calls.some((call) => /systemctl --user (re)?start|podman logs/.test(call)))
    assert.equal(readFileSync(envFile, 'utf8'), ENV_TEXT)
    assert.match(result.stdout, /^news-bot is held .*not started/m)
  })

  it('puts the previous image, environment file and sources back when the process does not log its start, and fails', () => {
    const { envFile, deploy } = deployment({ IMAGE_EXISTS: '1' })
    writeFileSync(envFile, 'OLD=1\n', { mode: 0o600 })
    const result = deploy()
    assert.equal(result.status, 1)
    const afterStart = result.calls.slice(result.calls.indexOf('systemctl --user restart news-bot') + 1)
    assert.deepEqual(
      afterStart.filter((call) => !call.startsWith('podman logs')),
      [
        'podman tag news-bot:previous news-bot:local',
        `git checkout --quiet --detach ${'a'.repeat(40)}`,
        'systemctl --user daemon-reload',
        'systemctl --user restart news-bot',
        'podman ps --all --filter name=news-bot'
      ]
    )
    assert.equal(readFileSync(envFile, 'utf8'), 'OLD=1\n')
    assert.ok(existsSync(join(dirname(envFile), 'failed-deployment.log')))
    assert.match(result.stderr, /did not log its start within 0s: the previous version \(a{40}\) is back/)
  })

  it('fails without a rollback when there is no previous version', () => {
    const result = deployment().deploy()
    assert.equal(result.status, 1)
    assert.ok(!result.calls.includes('podman tag news-bot:previous news-bot:local'))
    assert.match(result.stderr, /no previous version to put back/)
  })

  it('refuses an input without the token or with a line that is not KEY=value before anything changes', () => {
    for (const input of ['octocat\n', `octocat\ntoken\nGOOD=1\nnot a variable\n`, 'octocat\ntoken\n']) {
      const { envFile, deploy } = deployment({ STARTED: '1' }, input)
      const result = deploy()
      assert.equal(result.status, 1, input)
      assert.deepEqual(result.calls, [])
      assert.ok(!existsSync(envFile) && !existsSync(`${envFile}.new`))
    }
  })

  it('leaves the running version alone when the image cannot be pulled', () => {
    const { envFile, deploy } = deployment({ PULL_FAILS: '1', IMAGE_EXISTS: '1' })
    const result = deploy()
    assert.equal(result.status, 1)
    assert.match(result.stderr, /could not pull/)
    assert.ok(!result.calls.some((call) => /git checkout|tag|restart/.test(call)))
    assert.ok(!existsSync(envFile) && !existsSync(`${envFile}.new`))
  })

  it('with Docker, pulls with a configuration of its own and recreates the Compose service from the pulled image', () => {
    const result = deployment({ STARTED: '1', NEWS_BOT_RUNTIME: 'docker' }).deploy()
    assert.equal(result.status, 0, result.stderr)
    assert.ok(
      result.calls.some((call) => /^docker --config \S+ login --username octocat --password-stdin ghcr\.io$/.test(call))
    )
    assert.ok(result.calls.includes(`docker tag ${IMAGE} news-bot:local`))
    assert.ok(result.calls.includes('docker compose -f deploy/compose.yaml up -d --no-build --force-recreate'))
    assert.ok(!result.calls.some((call) => call.startsWith('systemctl')))
  })
})

describe('ssh-gate.sh', () => {
  /** A clone whose hold.sh and update.sh print what they were given, and a run of the gate with a command asked over SSH. */
  function gate(command, input = '') {
    const { home, run } = sandbox()
    const clone = join(home, 'news-bot')
    mkdirSync(join(clone, 'deploy'), { recursive: true })
    for (const name of ['hold.sh', 'update.sh']) {
      writeFileSync(join(clone, 'deploy', name), `echo "${name} $*"\ncat\n`)
    }
    const env = { NEWS_BOT_CLONE: clone, ...(command === undefined ? {} : { SSH_ORIGINAL_COMMAND: command }) }
    return run(GATE, [], env, input)
  }

  it('is valid shell', () => {
    assert.equal(spawnSync('sh', ['-n', GATE]).status, 0)
  })

  it('admits hold.sh with stop, start or status', () => {
    for (const action of ['stop', 'start', 'status']) {
      const result = gate(`hold.sh ${action}`)
      assert.equal(result.status, 0, result.stderr)
      assert.equal(result.stdout, `hold.sh ${action}\n`)
    }
  })

  it('admits update.sh with a full commit or none, as update.sh --pull, and passes standard input on', () => {
    const commit = '0123456789abcdef0123456789abcdef01234567'
    const result = gate(`update.sh ${commit}`, 'octocat\ntoken\n')
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, `update.sh --pull ${commit}\noctocat\ntoken\n`)
    assert.equal(gate('update.sh').stdout, 'update.sh --pull\n')
  })

  it('refuses anything else, and runs nothing', () => {
    const refused = [
      undefined,
      '',
      'sh -s -- stop',
      'hold.sh',
      'hold.sh restart',
      'hold.sh stop extra',
      'hold.sh stop;id',
      'hold.sh $(id)',
      'update.sh v0.2.0',
      'update.sh 0123456',
      'update.sh 0123456789ABCDEF0123456789ABCDEF01234567',
      'update.sh 0123456789abcdef0123456789abcdef01234567 x',
      'update.sh --runtime docker',
      '/home/ubuntu/news-bot/deploy/update.sh',
      'cat /opt/news-bot/news-bot.env',
      'hold.sh *'
    ]
    for (const command of refused) {
      const result = gate(command)
      assert.equal(result.status, 1, String(command))
      assert.equal(result.stdout, '', String(command))
      assert.match(result.stderr, /refused: this key runs only/)
    }
  })
})

describe('hold.sh', () => {
  const runHold = (args, env = {}) => {
    const box = sandbox()
    return { ...box, result: box.run(HOLD, args, { NEWS_BOT_HOLD: box.hold, ...env }) }
  }

  it('is valid shell', () => {
    assert.equal(spawnSync('sh', ['-n', HOLD]).status, 0)
  })

  it('stop puts the hold, then stops the service, and prints the state', () => {
    const { hold, result } = runHold(['stop'])
    assert.equal(result.status, 0, result.stderr)
    assert.ok(existsSync(hold))
    assert.deepEqual(result.calls, [
      'systemctl --user stop news-bot',
      'systemctl --user is-active news-bot',
      'podman ps --all --filter name=news-bot'
    ])
    assert.match(result.stdout, /^hold: on since \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/m)
    assert.match(result.stdout, /^service: inactive$/m)
  })

  it('start removes the hold, then starts the service', () => {
    const box = sandbox()
    writeFileSync(box.hold, '2026-12-03 10:00 UTC\n')
    const result = box.run(HOLD, ['start'], { NEWS_BOT_HOLD: box.hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(!existsSync(box.hold))
    assert.equal(result.calls[0], 'systemctl --user start news-bot')
    assert.match(result.stdout, /^hold: off$/m)
  })

  it('status changes nothing', () => {
    const box = sandbox()
    writeFileSync(box.hold, '2026-12-03 10:00 UTC\n')
    const result = box.run(HOLD, ['status'], { NEWS_BOT_HOLD: box.hold })
    assert.equal(result.status, 0, result.stderr)
    assert.ok(existsSync(box.hold))
    assert.ok(!result.calls.some((call) => /stop|start/.test(call)))
    assert.match(result.stdout, /^hold: on since 2026-12-03 10:00 UTC/m)
  })

  it('with Docker, stops and starts the Compose service of the clone', () => {
    const stop = runHold(['stop'], { NEWS_BOT_RUNTIME: 'docker', NEWS_BOT_CLONE: '/clone' })
    assert.equal(stop.result.status, 0, stop.result.stderr)
    assert.deepEqual(stop.result.calls, [
      'docker compose -f /clone/deploy/compose.yaml stop',
      'docker compose -f /clone/deploy/compose.yaml ps --all'
    ])
    const start = runHold(['start'], { NEWS_BOT_RUNTIME: 'docker', NEWS_BOT_CLONE: '/clone' })
    assert.equal(start.result.calls[0], 'docker compose -f /clone/deploy/compose.yaml up -d')
  })

  it('uses the runtime recorded by prepare-vm.sh', () => {
    const box = sandbox()
    mkdirSync(join(box.home, '.config/news-bot'), { recursive: true })
    writeFileSync(join(box.home, '.config/news-bot/runtime'), 'docker\n')
    const result = box.run(HOLD, ['status'], { NEWS_BOT_HOLD: box.hold })
    assert.match(result.calls[0], /^docker compose /)
  })

  it('refuses an unknown action or runtime before it changes anything', () => {
    const action = runHold(['restart'])
    assert.equal(action.result.status, 2)
    assert.match(action.result.stderr, /usage: deploy\/hold\.sh stop\|start\|status/)
    const runtime = runHold(['stop'], { NEWS_BOT_RUNTIME: 'lxc' })
    assert.equal(runtime.result.status, 2)
    for (const { hold, result } of [action, runtime]) {
      assert.deepEqual(result.calls, [])
      assert.ok(!existsSync(hold))
    }
  })
})

describe('the lock of hold.sh and update.sh', () => {
  const lockOf = (home) => join(home, '.config/news-bot/lock')

  it('update.sh, built or pulled, takes the lock in flock itself (-o) and waits for it', () => {
    const built = sandbox()
    const byHand = built.run(UPDATE, ['v0.2.0'])
    assert.equal(byHand.status, 0, byHand.stderr)
    assert.deepEqual(byHand.locks, [
      `flock -n ${lockOf(built.home)} true`,
      `flock -o ${lockOf(built.home)} sh ${UPDATE} v0.2.0`
    ])

    const pulled = sandbox()
    const commit = 'c'.repeat(40)
    const envFile = join(pulled.home, 'news-bot.env')
    const deployed = pulled.run(
      UPDATE,
      ['--pull', commit],
      { NEWS_BOT_ENV_FILE: envFile, STARTED: '1' },
      'octocat\ntoken\nLOG_LEVEL=info\n'
    )
    assert.equal(deployed.status, 0, deployed.stderr)
    assert.deepEqual(deployed.locks, [
      `flock -n ${lockOf(pulled.home)} true`,
      `flock -o ${lockOf(pulled.home)} sh ${UPDATE} --pull ${commit}`
    ])
    assert.equal(readFileSync(envFile, 'utf8'), 'LOG_LEVEL=info\n', 'standard input reaches the locked run')
  })

  it('hold.sh stop and start take the same lock; status does not wait for it', () => {
    for (const action of ['stop', 'start']) {
      const { home, run } = sandbox()
      const result = run(HOLD, [action])
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(result.locks, [`flock -n ${lockOf(home)} true`, `flock -o ${lockOf(home)} sh ${HOLD} ${action}`])
    }
    assert.deepEqual(sandbox().run(HOLD, ['status']).locks, [])
  })

  it('says that it waits while another deployment, stop or start holds the lock', () => {
    const result = sandbox().run(HOLD, ['stop'], { LOCK_BUSY: '1' })
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /^waiting for .*\/lock: a deployment, a stop or a start runs$/m)
    assert.ok(result.calls.includes('systemctl --user stop news-bot'), 'then it runs')
  })

  const realFlock = spawnSync('sh', ['-c', 'command -v flock'], { encoding: 'utf8' }).stdout.trim()
  it(
    'with the real flock, a stop waits until a running deployment releases the lock',
    { skip: !realFlock && 'no flock here (util-linux)' },
    () => {
      const { stubs, home, run } = sandbox()
      rmSync(join(stubs, 'flock'))
      mkdirSync(join(home, '.config/news-bot'), { recursive: true })
      const holder = spawnSync('sh', ['-c', `${realFlock} ${lockOf(home)} sleep 2 >/dev/null 2>&1 & sleep 0.5`], {
        encoding: 'utf8'
      })
      assert.equal(holder.status, 0)
      const started = Date.now()
      const result = run(HOLD, ['stop'], { PATH: `${stubs}:${process.env.PATH}` })
      assert.equal(result.status, 0, result.stderr)
      assert.ok(Date.now() - started >= 1000, 'the stop waited for the lock')
      assert.match(result.stdout, /^waiting for /m)
      assert.ok(result.calls.includes('systemctl --user stop news-bot'))
    }
  )
})

describe('news-bot.container', () => {
  const unit = readFileSync(UNIT, 'utf8')
  const compose = readFileSync(COMPOSE, 'utf8')

  it('runs the local image news-bot:local, which update.sh builds or tags, and never pulls one itself', () => {
    assert.match(unit, /^Image=localhost\/news-bot:local$/m)
    assert.match(unit, /^PodmanArgs=.*--pull=never/m)
  })

  it('reads the same environment file and config folder as the Compose file', () => {
    assert.match(unit, /^EnvironmentFile=\/opt\/news-bot\/news-bot\.env$/m)
    assert.match(compose, /env_file: \/opt\/news-bot\/news-bot\.env$/m)
    const volume = '/opt/news-bot/config:/app/packages/bot/config:ro'
    assert.match(unit, new RegExp(`^Volume=${volume}$`, 'm'))
    assert.ok(compose.includes(`- ${volume}`))
  })

  it('does not start while the hold of hold.sh exists, not even at boot', () => {
    assert.match(unit, /^ConditionPathExists=!\/opt\/news-bot\/hold$/m)
    assert.ok(readFileSync(HOLD, 'utf8').includes('/opt/news-bot/hold'))
    assert.ok(readFileSync(UPDATE, 'utf8').includes('/opt/news-bot/hold'))
  })

  it('comes back after a crash and starts at boot, and keeps its log within 10 MB', () => {
    assert.match(unit, /^Restart=always$/m)
    assert.match(unit, /^WantedBy=default\.target$/m)
    assert.match(unit, /^LogDriver=k8s-file$/m)
    assert.match(unit, /--log-opt max-size=10m/)
  })
})

describe('update.sh, the owner-edited files (I-10)', () => {
  const REAL_GIT = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim()
  const V1 = '{ "topics": "first" }\n'
  const V2 = '{ "topics": "second" }\n'
  const V3 = '{ "topics": "third" }\n'

  /**
   * A clone that is a real Git repository whose topics.json had the versions V1, V2, then V3 (the version checked out), with sources.json
   * added in the last commit and update.sh in it; the folder of the VM's files; and a run of update.sh with Git's history read for real.
   */
  function clone() {
    const box = sandbox()
    const root = join(box.home, 'clone')
    const config = join(root, 'packages/bot/config')
    const vm = join(box.home, 'vm-config')
    mkdirSync(config, { recursive: true })
    mkdirSync(join(root, 'deploy'))
    mkdirSync(vm)
    writeFileSync(join(root, 'deploy/update.sh'), readFileSync(UPDATE))
    writeFileSync(join(root, 'deploy/news-bot.container'), readFileSync(UNIT))
    const git = (...args) => {
      const result = spawnSync(REAL_GIT, args, { cwd: root, encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr)
    }
    git('init', '--quiet')
    git('config', 'user.email', 'test@example.com')
    git('config', 'user.name', 'test')
    for (const [version, files] of [
      [V1, ['topics.json']],
      [V2, ['topics.json']],
      [V3, ['topics.json', 'sources.json']]
    ]) {
      writeFileSync(join(config, 'topics.json'), version)
      if (files.includes('sources.json')) {
        writeFileSync(join(config, 'sources.json'), '{ "sources": [] }\n')
      }
      git('add', '-A')
      git('commit', '--quiet', '-m', 'a version')
    }
    const vars = { NEWS_BOT_CONFIG_DIR: vm, REAL_GIT }
    return {
      ...box,
      vm,
      update: () => box.run(join(root, 'deploy/update.sh'), ['v0.3.0'], vars),
      pull: (env) =>
        box.run(
          join(root, 'deploy/update.sh'),
          ['--pull', 'c'.repeat(40)],
          {
            ...vars,
            NEWS_BOT_ENV_FILE: join(box.home, 'news-bot.env'),
            NEWS_BOT_HEALTH_SECONDS: '0',
            NEWS_BOT_HEALTH_INTERVAL: '0',
            ...env
          },
          'octocat\nregistry-token-value\nLOG_LEVEL=info\n'
        )
    }
  }

  const read = (vm, name) => readFileSync(join(vm, name), 'utf8')

  it('replaces an unedited copy of an earlier version, keeping it as .previous, and copies a missing file', () => {
    const { vm, update } = clone()
    writeFileSync(join(vm, 'topics.json'), V1)
    const result = update()
    assert.equal(result.status, 0, result.stderr)
    assert.equal(read(vm, 'topics.json'), V3)
    assert.equal(read(vm, 'topics.json.previous'), V1)
    assert.equal(read(vm, 'sources.json'), '{ "sources": [] }\n')
    assert.match(result.stdout, /config: replaced topics\.json, an unedited copy of an earlier version/)
    assert.match(result.stdout, /config: copied sources\.json, new in this version/)
    assert.ok(
      result.calls.indexOf('podman build -t news-bot:local .') >
        result.calls.findIndex((call) => call.startsWith('git log'))
    )
  })

  it('keeps a file the owner edited, with a warning that names it', () => {
    const { vm, update } = clone()
    const edited = '{ "topics": "the owner\'s" }\n'
    writeFileSync(join(vm, 'topics.json'), edited)
    writeFileSync(join(vm, 'sources.json'), '{ "sources": [] }\n')
    const result = update()
    assert.equal(result.status, 0, result.stderr)
    assert.equal(read(vm, 'topics.json'), edited)
    assert.ok(!existsSync(join(vm, 'topics.json.previous')))
    assert.match(
      result.stderr,
      /warning: config: kept topics\.json, which was edited on the VM; this version's differs/
    )
    assert.match(result.stdout, /config: nothing to replace/)
  })

  it("leaves alone a file equal to the version's, and says there is nothing to replace", () => {
    const { vm, update } = clone()
    writeFileSync(join(vm, 'topics.json'), V3)
    writeFileSync(join(vm, 'sources.json'), '{ "sources": [] }\n')
    const result = update()
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /config: nothing to replace/)
    assert.doesNotMatch(result.stdout + result.stderr, /replaced|copied|warning/)
    assert.ok(!existsSync(join(vm, 'topics.json.previous')))
  })

  it('updates the files of a pulled version before it starts, and puts a replaced one back when the version does not start', () => {
    const { vm, pull } = clone()
    writeFileSync(join(vm, 'topics.json'), V2)
    const started = pull({ STARTED: '1', IMAGE_EXISTS: '1' })
    assert.equal(started.status, 0, started.stderr)
    assert.equal(read(vm, 'topics.json'), V3)

    const failed = clone()
    writeFileSync(join(failed.vm, 'topics.json'), V2)
    const result = failed.pull({ IMAGE_EXISTS: '1' })
    assert.equal(result.status, 1)
    assert.equal(read(failed.vm, 'topics.json'), V2)
    assert.ok(!existsSync(join(failed.vm, 'topics.json.previous')))
  })

  it('updates nothing, and says so, when the folder of the files is missing', () => {
    const result = sandbox().run(UPDATE, ['v0.2.0'])
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /config: no folder .*no-config, so no owner-edited file is updated/)
  })
})
