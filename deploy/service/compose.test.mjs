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

describe('the fetching server of the compose file (record 0015, 28.4)', () => {
  const withProfile = JSON.parse(
    execFileSync('docker', ['compose', '-f', FILE, '--profile', 'fetcher', 'config', '--format', 'json']).toString()
  )

  it('is off unless its profile is named: the same services start as before', () => {
    assert.ok(!('fetcher' in config.services))
    assert.deepEqual(Object.keys(withProfile.services).sort(), [...Object.keys(config.services), 'fetcher'].sort())
  })

  it("is the runner's image with the command of the fetching server, never built apart, with no port published and no file of the service", () => {
    const { fetcher } = withProfile.services
    const { runner } = withProfile.services

    assert.equal(fetcher.image, runner.image)
    assert.equal(fetcher.pull_policy, 'never')
    assert.equal(fetcher.build, undefined)
    assert.deepEqual(fetcher.command, ['node', 'apps/runner/dist/fetcher-main.js'])
    assert.equal(fetcher.ports, undefined)
    // The file is optional: where it is not there the parser leaves it out, and where it is it is the only one
    assert.deepEqual(
      (fetcher.env_file ?? []).map((file) => file.path.split('/').at(-1)),
      (fetcher.env_file ?? []).length === 0 ? [] : ['.env.fetcher']
    )
  })

  it('knows nothing of the store or the queue: neither their addresses nor their passwords are in its environment', () => {
    const names = Object.keys(withProfile.services.fetcher.environment)

    assert.deepEqual(names, ['FETCHER_PORT'])
    assert.equal(withProfile.services.fetcher.depends_on, undefined)
  })

  it('has a health check, a memory limit and a restart, as every service has', () => {
    const { fetcher } = withProfile.services

    assert.deepEqual(fetcher.healthcheck.test, ['CMD', 'node', 'apps/runner/dist/fetcher-main.js', 'check'])
    assert.ok(Number(fetcher.mem_limit) > 0)
    assert.equal(fetcher.restart, 'unless-stopped')
  })
})
