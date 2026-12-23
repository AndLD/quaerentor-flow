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
  const server = http.createServer((req, res) => res.end(name + ' ' + req.url + ' ' + req.headers['x-forwarded-proto']))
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

const secure = (path, host = 'localhost') =>
  answer(httpsRequest, { port: ports.https, path, servername: host, headers: { host }, ca: authority })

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

  it('advertises HTTP/3', async () => {
    assert.match((await secure('/')).headers['alt-svc'], /h3=/)
  })
})
