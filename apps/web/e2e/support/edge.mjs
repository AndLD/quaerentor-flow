// The edge of the web's end-to-end specs, as Caddy is in front of the service (record 0006): one origin for the browser, `/api/*` to the API and
// every other path to the web app, so that the session's cookie and the same-origin calls of the pages work as they do in production.
//
//   node apps/web/e2e/support/edge.mjs
import { createServer, request } from 'node:http'

const PORT = Number(process.env.E2E_EDGE_PORT ?? '3100')
const API = { host: '127.0.0.1', port: Number(process.env.E2E_API_PORT ?? '3101') }
const WEB = { host: '127.0.0.1', port: Number(process.env.E2E_WEB_PORT ?? '3102') }

const server = createServer((incoming, outgoing) => {
  const target = incoming.url === '/api' || incoming.url?.startsWith('/api/') ? API : WEB
  const forwarded = request(
    { ...target, method: incoming.method, path: incoming.url, headers: incoming.headers },
    (answer) => {
      outgoing.writeHead(answer.statusCode ?? 502, answer.headers)
      answer.pipe(outgoing)
    }
  )
  forwarded.on('error', () => {
    outgoing.writeHead(502).end()
  })
  incoming.pipe(forwarded)
})

// The live connection of the notifications is a WebSocket, which Caddy passes on as any other request
const upgraded = new Set()

server.on('upgrade', (incoming, socket, head) => {
  const forwarded = request({ ...API, method: incoming.method, path: incoming.url, headers: incoming.headers })
  const refuse = () => socket.destroy()
  forwarded.on('error', refuse)
  forwarded.on('response', refuse)
  forwarded.on('upgrade', (answer, upstream, upstreamHead) => {
    const headers = Object.entries(answer.headers).map(([name, value]) => `${name}: ${value}\r\n`)
    socket.write(`HTTP/1.1 101 Switching Protocols\r\n${headers.join('')}\r\n`)
    socket.write(upstreamHead)
    upstream.write(head)
    for (const [from, to] of [
      [socket, upstream],
      [upstream, socket]
    ]) {
      upgraded.add(from)
      from.on('error', () => to.destroy())
      from.on('close', () => {
        upgraded.delete(from)
        to.destroy()
      })
      from.pipe(to)
    }
  })
  forwarded.end()
})

server.listen(PORT)

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.closeAllConnections()
    for (const socket of upgraded) socket.destroy()
    server.close(() => process.exit(0))
  })
}
