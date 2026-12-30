/**
 * The command that starts a fetching server with its secret (28.10): on the compose network of the main server, the profile `fetcher` with the secret in its file; on another
 * machine, the runner's image with its secret, its port and its certificate. Shown once, with the secret in it; the runner's image is the one the runner of the main server runs (`$RUNNER_IMAGE`).
 */
export function fetcherStartCommand(address: string, secret: string): string {
  const url = new URL(address)
  if (url.protocol === 'http:') {
    const own = url.hostname === 'fetcher' && (url.port === '3003' || url.port === '')
    return [
      ...(own
        ? []
        : [
            '# The compose service is named fetcher and listens on 3003: the address of this server is http://fetcher:3003'
          ]),
      `printf 'FETCHER_SECRET=%s\\n' '${secret}' > deploy/service/.env.fetcher`,
      'docker compose -f deploy/service/compose.yaml --profile fetcher up -d fetcher'
    ].join('\n')
  }
  const port = url.port === '' ? '443' : url.port
  return [
    `podman run -d --replace --name fetcher --restart unless-stopped -p ${port}:${port} \\`,
    `  -e FETCHER_SECRET='${secret}' -e FETCHER_PORT=${port} \\`,
    '  -e FETCHER_TLS_CERT_FILE=/tls/cert.pem -e FETCHER_TLS_KEY_FILE=/tls/key.pem \\',
    '  -v /etc/fetcher-tls:/tls:ro,Z "$RUNNER_IMAGE" node apps/runner/dist/fetcher-main.js'
  ].join('\n')
}
