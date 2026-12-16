// The checked install of the service's images (I-50); the last block runs the script against a stand-in for npm.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { install, nativePackages } from './install.mjs'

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

describe('the checked install', () => {
  const attempt = (left) => {
    const lines = []
    let runs = 0
    const call = () =>
      install({ run: () => (runs += 1), missing: () => left[runs - 1] ?? [], report: (line) => lines.push(line) })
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

  it('stops with a reason after its last attempt', () => {
    const { call, runs } = attempt([['a'], ['a'], ['a']])

    assert.throws(call, /still missing after 3 attempts/)
    assert.equal(runs(), 3)
  })
})

describe('the script of the install', { skip: process.platform === 'win32' }, () => {
  const folder = mkdtempSync(join(tmpdir(), 'install-'))
  after(() => rmSync(folder, { recursive: true, force: true }))
  const lock = { packages: { 'node_modules/binary': { os: [process.platform], cpu: [process.arch] } } }
  writeFileSync(join(folder, 'package-lock.json'), JSON.stringify(lock))

  // A stand-in for npm: it leaves the package out until the call that `from` names
  const script = (from) => {
    rmSync(join(folder, 'node_modules'), { recursive: true, force: true })
    rmSync(join(folder, 'calls'), { force: true })
    const npm = `#!/bin/sh\necho "$@" >> calls\n[ "$(wc -l < calls)" -ge ${from} ] || exit 0\nmkdir -p node_modules/binary && touch node_modules/binary/package.json\n`
    writeFileSync(join(folder, 'npm'), npm)
    chmodSync(join(folder, 'npm'), 0o755)
    return { cwd: folder, env: { ...process.env, PATH: `${folder}${delimiter}${process.env.PATH}` }, stdio: 'pipe' }
  }
  const calls = () => readFileSync(join(folder, 'calls'), 'utf8').trim().split('\n')

  it('runs npm ci again until the package is there', () => {
    execFileSync(process.execPath, [SCRIPT], script(2))

    assert.deepEqual(calls(), ['ci --ignore-scripts', 'ci --ignore-scripts'])
  })

  it('fails the build when the package never arrives', () => {
    const { status, stderr } = spawnSync(process.execPath, [SCRIPT], script(99))

    assert.equal(status, 1)
    assert.match(stderr.toString(), /node_modules\/binary/)
    assert.equal(calls().length, 3)
  })
})
