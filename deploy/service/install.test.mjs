// The checked install of the service's images (I-50); the last block runs the script against a stand-in for npm.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FETCH_TIMEOUT_MS, install, nativePackages, networkFailure } from './install.mjs'

const SCRIPT = fileURLToPath(new URL('./install.mjs', import.meta.url))
const LOCKFILE = fileURLToPath(new URL('../../package-lock.json', import.meta.url))

describe('the native packages of a platform', () => {
  it('takes those of the platform and the processor, and leaves those of another C library', () => {
    const lock = {
      packages: {
        'node_modules/plain': {},
        'node_modules/x-linux-x64-gnu': { os: ['linux'], cpu: ['x64'] },
        'node_modules/x-linux-x64-musl': { os: ['linux'], cpu: ['x64'] },
        'node_modules/x-linux-x64': { os: ['linux'], cpu: ['x64'], libc: ['musl'] },
        'node_modules/x-linux-arm64-gnu': { os: ['linux'], cpu: ['arm64'] },
        'node_modules/x-darwin-x64': { os: ['darwin'], cpu: ['x64'] }
      }
    }

    assert.deepEqual(nativePackages(lock, { platform: 'linux', arch: 'x64' }), ['node_modules/x-linux-x64-gnu'])
  })

  it('finds the native binary of Next.js in the lockfile, on both processors of the deployments', () => {
    const lock = JSON.parse(readFileSync(LOCKFILE, 'utf8'))

    for (const arch of ['x64', 'arm64']) {
      assert.ok(nativePackages(lock, { platform: 'linux', arch }).includes(`node_modules/@next/swc-linux-${arch}-gnu`))
    }
  })
})

describe('the failures of npm that another attempt may mend', () => {
  it('reads the code of a failure of the network or of the registry', () => {
    for (const code of ['EIDLETIMEOUT', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'E503']) {
      assert.equal(networkFailure(`npm warn x\nnpm error code ${code}\nnpm error more`), code)
    }
  })

  it('reads none for a failure of the project', () => {
    for (const code of ['EUSAGE', 'EINTEGRITY', 'E404', 'ERESOLVE']) {
      assert.equal(networkFailure(`npm error code ${code}\nnpm error ETIMEDOUT in a message`), undefined)
    }
  })
})

describe('the checked install', () => {
  const attempt = (left, failures = []) => {
    const lines = []
    let runs = 0
    const run = () => failures[runs++]
    const call = () => install({ run, missing: () => left[runs - 1] ?? [], report: (line) => lines.push(line) })
    return { call, lines, runs: () => runs }
  }

  it('installs once when nothing is missing', () => {
    const { call, lines, runs } = attempt([[]])

    call()

    assert.equal(runs(), 1)
    assert.deepEqual(lines, [])
  })

  it('installs again when a package is missing, and names it', () => {
    const { call, lines, runs } = attempt([['node_modules/swc'], []])

    call()

    assert.equal(runs(), 2)
    assert.match(lines[0], /node_modules\/swc/)
  })

  it('installs again after a failure of the network', () => {
    const { call, lines, runs } = attempt([], ['npm ci failed with EIDLETIMEOUT'])

    call()

    assert.equal(runs(), 2)
    assert.match(lines[0], /EIDLETIMEOUT/)
  })

  it('stops with a reason after its last attempt', () => {
    const { call, runs } = attempt([['a'], ['a'], ['a']])

    assert.throws(call, /not complete after 3 attempts/)
    assert.equal(runs(), 3)
  })
})

describe('the script of the install', { skip: process.platform === 'win32' }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'install-'))
  after(() => rmSync(folder, { recursive: true, force: true }))
  const lock = { packages: { 'node_modules/binary': { os: [process.platform], cpu: [process.arch] } } }
  writeFileSync(join(folder, 'package-lock.json'), JSON.stringify(lock))

  // A stand-in for npm: until the call that `from` names it fails with `code`, or, with no code, leaves the package out
  const script = (from, code) => {
    rmSync(join(folder, 'node_modules'), { recursive: true, force: true })
    rmSync(join(folder, 'calls'), { force: true })
    const failure = code ? `{ echo "npm error code ${code}" >&2; exit 1; }` : 'exit 0'
    const npm = `#!/bin/sh\necho "$@" >> calls\n[ "$(wc -l < calls)" -ge ${from} ] || ${failure}\nmkdir -p node_modules/binary && touch node_modules/binary/package.json\n`
    writeFileSync(join(folder, 'npm'), npm)
    chmodSync(join(folder, 'npm'), 0o755)
    return { cwd: folder, env: { ...process.env, PATH: `${folder}${delimiter}${process.env.PATH}` }, stdio: 'pipe' }
  }
  const calls = () => readFileSync(join(folder, 'calls'), 'utf8').trim().split('\n')
  const CI = `ci --ignore-scripts --fetch-timeout=${FETCH_TIMEOUT_MS}`
  const run = (options, args = []) => spawnSync(process.execPath, [SCRIPT, ...args], options)

  it('runs npm ci again until the package is there', () => {
    execFileSync(process.execPath, [SCRIPT], script(2))

    assert.deepEqual(calls(), [CI, CI])
  })

  it('runs npm ci again after a download that hangs, and shows what npm wrote', () => {
    const { status, stderr } = run(script(2, 'EIDLETIMEOUT'))

    assert.equal(status, 0)
    assert.match(stderr.toString(), /npm error code EIDLETIMEOUT/)
    assert.match(stderr.toString(), /attempt 1 of 3: npm ci failed with EIDLETIMEOUT/)
    assert.deepEqual(calls(), [CI, CI])
  })

  it('stops at the bound when the network keeps failing', () => {
    const { status } = run(script(99, 'ECONNRESET'))

    assert.equal(status, 1)
    assert.equal(calls().length, 3)
  })

  it('does not repeat another failure', () => {
    const { status, stderr } = run(script(99, 'EUSAGE'))

    assert.equal(status, 1)
    assert.match(stderr.toString(), /npm ci failed with status 1/)
    assert.equal(calls().length, 1)
  })

  it('passes its arguments to npm ci, and checks no native package of such an install', () => {
    const { status } = run(script(99), ['--omit=dev'])

    assert.equal(status, 0)
    assert.deepEqual(calls(), [`${CI} --omit=dev`])
  })

  it('fails the build when the package never arrives', () => {
    const { status, stderr } = run(script(99))

    assert.equal(status, 1)
    assert.match(stderr.toString(), /node_modules\/binary/)
    assert.equal(calls().length, 3)
  })
})
