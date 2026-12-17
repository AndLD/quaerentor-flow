// The scripts of a server of the service: the forced command of the deployment's key, and what the compose file of a server keeps closed.
// What service.sh does with a runtime is rehearsed for real by rehearsal.sh (CI: the job "service deployment").
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'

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

  it('publishes the proxy only: HTTP, HTTPS and HTTP/3', () => {
    const published = services.filter(([, service]) => service.ports?.length)

    assert.deepEqual(
      published.map(([name]) => name),
      ['caddy']
    )
    assert.deepEqual(
      published[0][1].ports.map(({ published: port, protocol }) => `${port}/${protocol}`),
      ['80/tcp', '443/tcp', '443/udp']
    )
  })

  it('gives every service a health check, a memory limit and a restart', () => {
    assert.equal(services.length, 5)
    for (const [name, service] of services) {
      assert.ok(service.healthcheck?.test, name)
      assert.ok(Number(service.mem_limit) > 0, name)
      assert.equal(service.restart, 'unless-stopped', name)
    }
  })
})
