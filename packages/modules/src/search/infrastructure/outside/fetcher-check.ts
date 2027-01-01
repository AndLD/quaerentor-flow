import {
  FETCHER_CHECK_OUTCOME,
  type FetcherCheckAsk,
  type FetcherCheckResult,
  type FetcherStates,
  type Logger,
  type SecretCipher
} from '@quaerentor/kernel'
import { TransportUnavailable, UNAVAILABLE } from '../../application/outside-transport.js'
import { fetcherSecretPlace, type FetchingSnapshot } from '../../domain/fetching-servers.js'
import type { ConnectionGuard } from './fetcher-address.js'
import { proveCertificate } from './fetcher-tls.js'
import { RemoteGuardedFetcher } from './remote-guarded-fetcher.js'

export interface FetcherCheckParts {
  readonly store: {
    read(): Promise<FetchingSnapshot>
    markChecked(
      name: string,
      certificateFingerprint?: string,
      read?: { readonly address: string; readonly sealedSecret: string }
    ): Promise<number>
  }
  /** The key pair that opens the secrets: the check runs where it is, a runner. */
  readonly cipher: SecretCipher
  /** Where what the check saw is kept for the page of the admins, beside what the requests see (28.5). */
  readonly states?: FetcherStates
  readonly log: Pick<Logger, 'warn'>
  /** Judges the remote address of every connection of the check (I-247): the tests give their own. */
  readonly guard?: ConnectionGuard
}

/**
 * The check of a fetching server (28.10): asks it whether it answers and knows the secret. For a server on TLS that has pinned no certificate yet, the first check proves
 * the certificate with the secret, without sending the secret over a connection that it does not trust, and pins it; a pinned one is refused when it shows another, unless
 * an admin says it changed on purpose, which the proof of the secret then confirms. A server that passes may be given sources; one that does not says why. A server behind a proxy
 * that holds its certificate cannot prove it, and is trusted by the authorities that Node trusts, as before. Never says a secret.
 */
export async function checkFetchingServer(parts: FetcherCheckParts, ask: FetcherCheckAsk): Promise<FetcherCheckResult> {
  const snapshot = await parts.store.read()
  const server = snapshot.servers.find(({ name }) => name === ask.name)
  if (server === undefined) return { outcome: FETCHER_CHECK_OUTCOME.NoAnswer, detail: 'there is no such server' }
  let secret: string
  try {
    secret = parts.cipher.decrypt(server.sealedSecret, fetcherSecretPlace(server.name))
  } catch (error) {
    parts.log.warn({ err: error, server: server.name }, 'The secret of a fetching server does not open here')
    return { outcome: FETCHER_CHECK_OUTCOME.NoRunner, detail: 'its secret does not open in the runner that checks it' }
  }
  const { address } = server
  const read = { address, sealedSecret: server.sealedSecret }
  const onTls = new URL(address).protocol === 'https:'
  const guarded = parts.guard === undefined ? {} : { guard: parts.guard }
  let pinned = server.certificateFingerprint ?? undefined
  let newPin: string | undefined
  try {
    if (onTls && (pinned === undefined || ask.trustNewCertificate)) {
      const proof = await proveCertificate(address, secret, undefined, undefined, parts.guard)
      if (proof.kind === 'wrong-secret') return seen(parts, server.name, FETCHER_CHECK_OUTCOME.WrongSecret)
      if (proof.kind === 'not-fetcher') return seen(parts, server.name, FETCHER_CHECK_OUTCOME.NotFetcher)
      if (proof.kind === 'unproven') {
        // With no pin to keep, a certificate of an authority that Node trusts is still a way: the same check as before 28.10
        if (pinned !== undefined)
          return seen(parts, server.name, FETCHER_CHECK_OUTCOME.CertificateUnproven, proof.detail)
        await new RemoteGuardedFetcher({ address, secret, ...guarded }).ready().catch((error: unknown) => {
          throw error instanceof TransportUnavailable && error.kind === UNAVAILABLE.Certificate
            ? new TransportUnavailable(address, proof.detail, false, UNAVAILABLE.Certificate)
            : error
        })
        await parts.store.markChecked(server.name, undefined, read)
        parts.states?.record(server.name, true)
        return { outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: false }
      }
      newPin = proof.fingerprint
      pinned = proof.fingerprint
    }
    await new RemoteGuardedFetcher({
      address,
      secret,
      ...guarded,
      ...(pinned !== undefined && { fingerprint: pinned })
    }).ready()
  } catch (error) {
    // Whatever else goes wrong is the caller's to say: the door's handler tells that the check failed
    if (!(error instanceof TransportUnavailable)) throw error
    const outcome = {
      [UNAVAILABLE.Secret]: FETCHER_CHECK_OUTCOME.WrongSecret,
      [UNAVAILABLE.NotFetcher]: FETCHER_CHECK_OUTCOME.NotFetcher,
      [UNAVAILABLE.Certificate]:
        pinned !== undefined && newPin === undefined
          ? FETCHER_CHECK_OUTCOME.CertificateChanged
          : FETCHER_CHECK_OUTCOME.CertificateUnproven,
      [UNAVAILABLE.Address]: FETCHER_CHECK_OUTCOME.AddressRefused,
      [UNAVAILABLE.Full]: FETCHER_CHECK_OUTCOME.Ok,
      [UNAVAILABLE.Connection]: FETCHER_CHECK_OUTCOME.NoAnswer
    }[error.kind]
    // A server that is full answers, knows the secret, and is the one pinned: it passes the check
    if (outcome !== FETCHER_CHECK_OUTCOME.Ok) return seen(parts, server.name, outcome, error.reason)
  }
  await parts.store.markChecked(server.name, newPin, read)
  parts.states?.record(server.name, true)
  return { outcome: FETCHER_CHECK_OUTCOME.Ok, pinned: pinned !== undefined }
}

/** A check that failed: the state of the server for the page says it does not answer when it was not reached, and the result says why. */
function seen(
  parts: FetcherCheckParts,
  name: string,
  outcome: FetcherCheckResult['outcome'],
  detail?: string
): FetcherCheckResult {
  if (outcome === FETCHER_CHECK_OUTCOME.NoAnswer) parts.states?.record(name, false)
  return { outcome, ...(detail !== undefined && { detail }) }
}
