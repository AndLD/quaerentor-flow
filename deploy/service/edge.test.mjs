// The edge of a server (record 0006, task 16.2) run for real: the pinned Caddy with Caddyfile.server, two stand-ins for the web app and the API,
// and the domain `localhost`, for which Caddy issues a certificate of its own authority, so nothing is asked of Let's Encrypt. CI runs this.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'

const here = (name) => fileURLToPath(new URL(name, import.meta.url))
const imageOf = (file, pattern) => pattern.exec(readFileSync(here(file), 'utf8'))[0]
const CADDY = imageOf('./compose.yaml', /docker\.io\/library\/caddy:[^\s]+/)
const NODE = imageOf('./Dockerfile', /docker\.io\/library\/node:[^\s]+/)

const run = `edge-test-${process.pid}`
const names = { network: run, upstreams: `${run}-upstreams`, caddy: `${run}-caddy` }
const docker = (...args) => execFileSync('docker', args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString()

// Stands in for both: the web app on 3000 and the API on 3001 name themselves, and the API answers a WebSocket upgrade and echoes one frame,
// in two pieces a moment apart for a path that ends with `?split`
const UPSTREAMS = `
const http = require('node:http'), { createHash } = require('node:crypto')
const serve = (name, port) => {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST') {
      // What a gateway's webhook reaches: the body byte by byte (its signature is over them), the signature and the content type, and who answered
      const chunks = []
      req.on('data', (chunk) => chunks.push(chunk))
      return req.on('end', () =>
        res.end(JSON.stringify({ name, url: req.url, signature: req.headers['creem-signature'] ?? null, type: req.headers['content-type'] ?? null, body: Buffer.concat(chunks).toString('base64') }))
      )
    }
    res.end(req.url.endsWith('/forwarded') ? JSON.stringify([req.headers['x-forwarded-for'], req.headers.forwarded, req.headers['x-real-ip']]) : name + ' ' + req.url + ' ' + req.headers['x-forwarded-proto'])
  })
  server.on('upgrade', (req, socket) => {
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    socket.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: ' + accept + '\\r\\n\\r\\n')
    socket.on('data', (frame) => {
      if (!req.url.endsWith('?split')) return socket.write(frame)
      socket.write(frame.subarray(0, 1))
      setTimeout(() => socket.write(frame.subarray(1)), 100)
    })
  })
  server.listen(port)
}
serve('web', 3000)
serve('api', 3001)
`

let ports
let authority

const portOf = (port) => Number(docker('port', names.caddy, `${port}/tcp`).split('\n')[0].split(':').pop())

function answer(request, options) {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', agent: false, timeout: 5000, ...options }, (response) => {
      let body = ''
      response.on('data', (chunk) => (body += chunk))
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }))
    })
    sent.on('timeout', () => sent.destroy(new Error('no answer')))
    sent.on('error', reject)
    sent.end()
  })
}

/** A POST of a raw body, as a gateway sends its webhook. */
function post(path, body, headers) {
  return new Promise((resolve, reject) => {
    const sent = httpsRequest(
      {
        host: '127.0.0.1',
        port: ports.https,
        path,
        method: 'POST',
        servername: 'localhost',
        ca: authority,
        agent: false,
        timeout: 5000,
        headers: { host: 'localhost', ...headers }
      },
      (response) => {
        let text = ''
        response.on('data', (chunk) => (text += chunk))
        response.on('end', () => resolve({ status: response.statusCode, text }))
      }
    )
    sent.on('timeout', () => sent.destroy(new Error('no answer')))
    sent.on('error', reject)
    sent.end(body)
  })
}

const secure = (path, host = 'localhost', headers = {}) =>
  answer(httpsRequest, { port: ports.https, path, servername: host, headers: { host, ...headers }, ca: authority })

/** Sends an upgrade and one frame, and answers with what came back after the handshake. */
function webSocket(path, frame) {
  return new Promise((resolve, reject) => {
    const sent = httpsRequest({
      host: '127.0.0.1',
      port: ports.https,
      path,
      servername: 'localhost',
      ca: authority,
      agent: false,
      headers: {
        host: 'localhost',
        connection: 'Upgrade',
        upgrade: 'websocket',
        'sec-websocket-version': '13',
        'sec-websocket-key': randomBytes(16).toString('base64')
      }
    })
    sent.on('upgrade', (response, socket, head) => {
      // The echo may come in more than one piece: it is read until it is as long as what was sent, or until none comes any more
      let data = head
      const done = () => {
        socket.destroy()
        resolve({ status: response.statusCode, data })
      }
      socket.setTimeout(5000, done)
      socket.on('close', done)
      socket.on('data', (piece) => {
        data = Buffer.concat([data, piece])
        if (data.length >= frame.length) done()
      })
      socket.write(frame)
    })
    sent.on('response', (response) => reject(new Error(`no upgrade: ${response.statusCode}`)))
    sent.on('error', reject)
    sent.end()
  })
}

/** The names of the two sites of the edge; Caddy makes the certificate of each by itself, one after the other. */
const SITES = ['localhost', 'www.localhost']

/** Caddy makes its authority and the certificates after its start: the edge is ready when it answers TLS for every name of its sites. */
async function ready() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      authority = docker('exec', names.caddy, 'cat', '/data/caddy/pki/authorities/local/root.crt')
      for (const site of SITES) await secure('/', site)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  }
  throw new Error(`the edge did not answer: ${docker('logs', names.caddy)}`)
}

describe('the edge of a server', () => {
  it('listens on the addresses of CADDY_BIND and reaches the upstreams that it is told (a proxy on the host network, I-214)', () => {
    const listening = (file, env) => {
      const config = docker(
        ...['run', '--rm', ...env.flatMap((value) => ['-e', value])],
        ...[
          '-v',
          `${here('./' + file)}:/etc/caddy/${file}:ro`,
          '-v',
          `${here('./routes.caddy')}:/etc/caddy/routes.caddy:ro`
        ],
        ...[
          '-v',
          `${here('./sites.caddy')}:/etc/caddy/sites.caddy:ro`,
          CADDY,
          'caddy',
          'adapt',
          '--config',
          `/etc/caddy/${file}`
        ]
      )
      return JSON.parse(config).apps.http.servers
    }
    const plain = { env: ['SITE_DOMAIN=localhost'] }
    const listens = (file, env) => Object.values(listening(file, env)).flatMap((server) => server.listen)
    const dials = (file, env) => JSON.stringify(Object.values(listening(file, env)).map((server) => server.routes))

    assert.deepEqual([...new Set(listens('Caddyfile.server', plain.env))].sort(), [':443'])
    assert.deepEqual(
      [...new Set(listens('Caddyfile.server', ['SITE_DOMAIN=localhost', 'CADDY_BIND=127.0.0.1 [::1]']))].sort(),
      ['127.0.0.1:443', '[::1]:443']
    )
    assert.deepEqual(listens('Caddyfile', ['CADDY_BIND=127.0.0.1']), ['127.0.0.1:80'])
    assert.deepEqual(listens('Caddyfile', []), [':80'])
    assert.match(dials('Caddyfile', []), /"dial":"api:3001"[\s\S]*"dial":"web:3000"/)
    const told = dials('Caddyfile', ['API_UPSTREAM=127.0.0.1:3001', 'WEB_UPSTREAM=127.0.0.1:3000'])
    assert.match(told, /"dial":"127\.0\.0\.1:3001"[\s\S]*"dial":"127\.0\.0\.1:3000"/)
    assert.doesNotMatch(told, /api:3001|web:3000/)
  })

  it('keeps the forced renewal to the trial, which asks the staging authority only', () => {
    const [server, trial] = ['./Caddyfile.server', './Caddyfile.trial'].map((name) => readFileSync(here(name), 'utf8'))

    assert.doesNotMatch(server, /staging|renewal_window_ratio/)
    assert.match(trial, /acme_ca https:\/\/acme-staging-v02/)
    assert.match(trial, /renewal_window_ratio/)
  })

  before(async () => {
    docker('network', 'create', names.network)
    docker(
      'run',
      '-d',
      '--name',
      names.upstreams,
      '--network',
      names.network,
      '--network-alias',
      'web',
      '--network-alias',
      'api',
      NODE,
      'node',
      '-e',
      UPSTREAMS
    )
    docker(
      'run',
      '-d',
      '--name',
      names.caddy,
      '--network',
      names.network,
      '-p',
      '127.0.0.1:0:80',
      '-p',
      '127.0.0.1:0:443',
      '-v',
      `${here('./Caddyfile.server')}:/etc/caddy/Caddyfile:ro`,
      '-v',
      `${here('./routes.caddy')}:/etc/caddy/routes.caddy:ro`,
      '-v',
      `${here('./sites.caddy')}:/etc/caddy/sites.caddy:ro`,
      '-e',
      'SITE_DOMAIN=localhost',
      CADDY
    )
    ports = { http: portOf(80), https: portOf(443) }
    await ready()
  })

  after(() => {
    for (const container of [names.caddy, names.upstreams]) {
      try {
        docker('rm', '-f', '-v', container)
      } catch {
        // never started
      }
    }
    docker('network', 'rm', names.network)
  })

  it('serves the web app over HTTPS and tells it the scheme', async () => {
    assert.equal((await secure('/uk')).body, 'web /uk https')
  })

  it('routes /api to the API', async () => {
    assert.equal((await secure('/api/ready')).body, 'api /api/ready https')
  })

  it('sends HTTP on to HTTPS', async () => {
    const response = await answer(httpRequest, { port: ports.http, path: '/uk?a=1', headers: { host: 'localhost' } })

    assert.equal(response.status, 308)
    assert.equal(response.headers.location, 'https://localhost/uk?a=1')
  })

  it('sends www on to the domain itself', async () => {
    const response = await secure('/uk?a=1', 'www.localhost')

    assert.equal(response.status, 301)
    assert.equal(response.headers.location, 'https://localhost/uk?a=1')
  })

  it('passes a WebSocket of the API through', async () => {
    const frame = Buffer.from([0x81, 0x02, ...Buffer.from('hi')])

    const { status, data } = await webSocket('/api/notifications', frame)

    assert.equal(status, 101)
    assert.deepEqual(data, frame)
  })

  it('reads an echo that comes back in two pieces', async () => {
    const frame = Buffer.from([0x81, 0x02, ...Buffer.from('hi')])

    const { data } = await webSocket('/api/notifications?split', frame)

    assert.deepEqual(data, frame)
  })

  it('tells the upstreams the address the connection came from, and never a forged one (I-214)', async () => {
    const seen = async (path, headers) => JSON.parse((await secure(path, 'localhost', headers)).body)
    const forged = {
      'x-forwarded-for': '203.0.113.9, 198.51.100.1',
      forwarded: 'for=203.0.113.9',
      'x-real-ip': '203.0.113.9'
    }

    const [own] = await seen('/api/forwarded', {})
    for (const path of ['/api/forwarded', '/forwarded']) {
      assert.deepEqual(await seen(path, forged), [own, null, null], path)
    }
    assert.match(own, /^[0-9a-f.:]+$/)
  })

  // Task 17.14: the gateway's webhooks reach the API through the edge, whatever the mode of the service: the maintenance mode is the API's own and lets these
  // routes through (@MaintenanceExempt, proved by the API's tests), and the edge has no page of its own that could stand in their way. The signature is an
  // HMAC of the raw body, so the body must arrive byte for byte, and an unsigned request must reach the API, which refuses it (401), not be answered here.
  for (const path of ['/api/billing/webhook', '/api/billing/webhook/test']) {
    it(`passes the gateway's webhook at ${path} to the API with its body and its signature untouched`, async () => {
      // Spaces, a line end, a multi-byte character and a lone escape, none of which a proxy may normalise
      const body = Buffer.from('{ "id": "evt_1",\n "note": "Привіт, світ — ✓ \\u00e9",   "n": 1.50 }\n', 'utf8')
      const signature = 'a'.repeat(64)

      const { status, text } = await post(path, body, {
        'content-type': 'application/json',
        'creem-signature': signature
      })

      const seen = JSON.parse(text)
      assert.equal(status, 200)
      assert.equal(seen.name, 'api', 'the API answers, never the web app')
      assert.equal(seen.url, path)
      assert.equal(seen.signature, signature)
      assert.equal(seen.type, 'application/json')
      assert.ok(Buffer.from(seen.body, 'base64').equals(body), 'the body arrived byte for byte')
    })

    it(`hands an unsigned request at ${path} to the API as it is, for the API to refuse`, async () => {
      const { status, text } = await post(path, Buffer.from('{}'), { 'content-type': 'application/json' })

      assert.equal(status, 200)
      const { name, url, signature, type } = JSON.parse(text)
      assert.deepEqual(
        { name, url, signature, type },
        { name: 'api', url: path, signature: null, type: 'application/json' }
      )
    })
  }

  it('sends a webhook that was registered with http on to https with the same method and body kept (308)', async () => {
    const sent = await new Promise((resolve, reject) => {
      const request = httpRequest(
        {
          host: '127.0.0.1',
          port: ports.http,
          path: '/api/billing/webhook/test',
          method: 'POST',
          headers: { host: 'localhost' }
        },
        resolve
      )
      request.on('error', reject)
      request.end('{}')
    })

    assert.equal(sent.statusCode, 308)
    assert.equal(sent.headers.location, 'https://localhost/api/billing/webhook/test')
  })

  it('advertises HTTP/3', async () => {
    assert.match((await secure('/')).headers['alt-svc'], /h3=/)
  })
})
