import { createServer, type Server, type ServerResponse } from 'node:http'
import { API_ROUTES, HEALTH_STATUS } from '@quaerentor/contracts'

function answer(response: ServerResponse, status: number): void {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(status === 200 ? JSON.stringify({ status: HEALTH_STATUS.Ok }) : '')
}

/** The runner serves no API: only the health and readiness checks that its container asks (record 0002). */
export function startHealthServer(port: number, isReady: () => Promise<boolean>): Promise<Server> {
  const server = createServer((request, response) => {
    if (request.url === API_ROUTES.health.path) answer(response, 200)
    else if (request.url === API_ROUTES.ready.path) {
      void isReady().then((ready) => {
        answer(response, ready ? 200 : 503)
      })
    } else answer(response, 404)
  })
  return new Promise((resolve) => {
    server.listen(port, () => {
      resolve(server)
    })
  })
}
