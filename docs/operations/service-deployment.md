[← README](../../README.md)

# The service on its server

How the service of 0.2.0 runs on the servers of [the hosting guide](./hosting.md), by record [0006](../development-plan/cross-cutting/decisions/0006-hosting-edge-and-tls.md).
The deployment of 0.1.0 (the news bot on its micro VM) has its own [guide](./deployment.md) and goes on as it was.

## 1. The address and HTTPS

The website's address is **one setting**, `SITE_DOMAIN` (the variable of the GitHub environment `production`); no code names a domain. Production starts on `quaerentor.duckdns.org`: it and every name under it
lead to the server. Caddy ([`deploy/service/Caddyfile.server`](../../deploy/service/Caddyfile.server)) serves HTTPS on it, sends `www.` and HTTP to it, asks Let's Encrypt for both certificates by HTTP-01, renews
them by itself and keeps them in a volume that outlives a new deployment. The API is under `/api`, a WebSocket passes through it, and the web app has everything else. HSTS waits for the final domain.

**A first try** spends none of the limits of Let's Encrypt: set the variable `CERTIFICATE_TRIAL` to `on` before the first deployment. Caddy then asks Let's Encrypt's staging authority
([`Caddyfile.trial`](../../deploy/service/Caddyfile.trial)), a browser warns of the certificate, and **the renewal is tried at once**: its log says `certificate renewed successfully` for both names, and again every few
minutes, which the staging authority allows. Then delete the variable and deploy once more: Caddy asks the production authority.

**The check from outside**, from your machine, with your domain for `<domain>`:

```bash
curl -sI http://<domain>/uk
```

`308` and a `Location` of `https://`. Then the certificate's issuer and days, and the API:

```bash
echo | openssl s_client -connect <domain>:443 -servername <domain> 2>/dev/null | openssl x509 -noout -issuer -dates
```

```bash
curl -s https://<domain>/api/ready
```

The service has no WebSocket endpoint yet: one passing through the edge is checked by [`edge.test.mjs`](../../deploy/service/edge.test.mjs), with the same Caddy and Caddyfile, and against the server once one exists.

## 2. The move to the final domain

`quaerentor.eu.org` is asked for and waits for an approval by hand; its DNS will be at deSEC. When it is granted:

1. At deSEC: `A` of the domain and of `www` to the server's address.
2. `SITE_DOMAIN` to the new name in the GitHub environment, then a deployment: Caddy asks for the new certificates by itself.
3. The old name redirects to the new one for a year (record 0006): add a block `<old domain> { redir https://<new domain>{uri} permanent }` to `Caddyfile.server`, by a pull request, with `SITE_DOMAIN_OLD`.
4. With Google on by then: the pool's callback and sign-out addresses (`-var site_url=…`, [the sign-in guide](./identity.md#7-the-sign-in-with-google)), and the redirect URI at Google.
5. With SES by then (16.7): the domain's identity, its DKIM, SPF and MAIL FROM records, and the pool's sender.
6. The links of the website, the emails and the sitemap, and Search Console's record.
7. HSTS, once the new domain has worked for a week.
