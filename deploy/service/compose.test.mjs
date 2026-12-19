// The compose files of the service (record 0006) read as both runtimes read them; CI runs this with Docker's parser.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const FILE = fileURLToPath(new URL('./compose.yaml', import.meta.url))
const config = JSON.parse(execFileSync('docker', ['compose', '-f', FILE, 'config', '--format', 'json']).toString())
const services = Object.entries(config.services)

describe('the compose file of the service', () => {
  it('runs the web app, the API, the runner, the database, the queue and the proxy', () => {
    assert.deepEqual(Object.keys(config.services).sort(), ['api', 'caddy', 'postgres', 'redis', 'runner', 'web'])
  })

  it('gives every service a health check, a memory limit and a restart', () => {
    for (const [name, service] of services) {
      assert.ok(service.healthcheck?.test, `${name} has no health check`)
      assert.ok(Number(service.mem_limit) > 0, `${name} has no memory limit`)
      assert.equal(service.restart, 'unless-stopped', name)
    }
  })

  it('publishes the proxy only, on this machine only', () => {
    const published = services.filter(([, service]) => service.ports?.length)

    assert.deepEqual(
      published.map(([name]) => name),
      ['caddy']
    )
    assert.equal(config.services.caddy.ports[0].host_ip, '127.0.0.1')
  })

  it('names every image it pulls by digest', () => {
    for (const [name, service] of services.filter(([, candidate]) => !candidate.build)) {
      assert.match(service.image, /@sha256:[0-9a-f]{64}$/, name)
    }
  })
})
