[← Design records](./README.md)

# 0008 — The secrets and the costs of users' bots: a hybrid post-quantum envelope that only the runners open, and each user's own keys

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

**Partly superseded by [record 0013](./0013-the-test-mode.md) (2026-12-21):** the service has keys of its own for the test runs, and for them alone; a user's bot at work
still runs on its user's keys, and everything else here holds.

**Added by [I-188](../../issues/archived/I-188.md) (2026-12-24):** a bot may have keys of its own beside the user's, kept in the same envelope in the
table `bot_api_keys` (the place of a record is `bot_api_keys/<bot>/<provider>/key`), and a run of the bot spends its own key of a provider, else the
user's; one that fails never falls back to the user's ([the keys of a bot](../../../product/accounts.md#the-keys-of-a-bot)). Everything else here holds.

**Changed by the owner on 2026-12-24 ([13.21](../../phases/phase-13-admin-area/13.21.md)):** an admin may choose for one user that their bots work on **the
service's keys** and not on the user's own. Then "a user's bot at work runs on its user's keys", "the service has no key of its own for the users' bots" and
"the service never spends on their behalf" do not hold for that user: every request of their bots takes a key of the service, reserved against its cap,
and never falls back to the user's keys ([the rule](../../../product/accounts.md#the-services-keys-for-a-user)). For every other user all of this record holds.

## Context

A user's bot publishes with the token of the user's own Telegram bot, and searches and writes with the user's own keys of the search service and
of the language model ([accounts: the API keys](../../../product/accounts.md#the-api-keys), [a user's bot](../../../product/bots.md#a-destination-and-its-token));
a data request may hold one of the user's keys in a header ([data requests](../../../product/data-requests.md#defining-a-request)). The
owner's draft said the tokens would be hashed; a hash cannot be turned back into the token that calls Telegram, so they are **encrypted**.
The first version's free tiers hold one bot (about 20 requests a day of the model's free tier, 1,000 searches a month), not many users' bots
([R13](../risk-register.md)).

The owner answered on 2026-12-10: each user's own keys, the service paying for neither (Q10); the tokens and keys stored with a hybrid
post-quantum scheme (X25519 and ML-KEM-768 wrap a fresh key, AES-256-GCM encrypts the value), one key pair for the runner role, the API holding
only the public key, checking a token when it is saved and keeping a masked hint, only the runners decrypting; each value with a format version,
an algorithm id and a key id; one port, `SecretCipher`; an offline backup of the private key; hybrid post-quantum key exchange on the
connections where the other side supports it; no new RSA keys; an inventory of the algorithms in this record; no KMS for now (T13).

What the platform offers (read on 2026-12-12): Node.js's `crypto` has ML-KEM-768 with `crypto.encapsulate()` and `crypto.decapsulate()` from
**v24.7.0**, on OpenSSL 3.5; the 24 line bundles OpenSSL 3.5; `@noble/post-quantum` offers ML-KEM-768 and an `ml_kem768_x25519` hybrid in
pure JavaScript, without an independent audit. Caddy 2.10 and later offer X25519MLKEM768 in TLS by default. The project's runtime is Node.js
22 ([profile](../../../profile.md#7-runtime-versions)).

## Options

**Storing the secrets (T13)**

1. **AES-256-GCM with one symmetric key** in the environment of every process — simple; the API, which faces the internet, holds the key that
   opens every token.
2. **AWS KMS, envelope encryption** — the key never leaves AWS; a call per decryption, a dependency on AWS in the runner, and no post-quantum wrap.
3. **A hybrid public-key envelope** (the owner's choice) — the API encrypts with a public key and cannot decrypt; only the runners, which need
   the secrets, hold the private key; post-quantum and classical at once, so that either alone breaking does not open the store.

**The library of the post-quantum part**

1. **Node.js's own `crypto`** (OpenSSL 3.5) — audited code, no dependency; needs Node.js 24.7 or later.
2. **`@noble/post-quantum`** — runs on Node.js 22; a young library with no independent audit.

**Whose keys (Q10)**

1. **The service's keys,** with a quota per plan — the service pays as it grows, and one quota spent stops every bot.
2. **Each user's own keys** (the owner's choice) — each user has their own free tier; a user without keys cannot run a bot.
3. **The service's for a trial, then the user's** — two paths to build and guard.

## Decision

The hybrid envelope (option 3), with Node.js's own `crypto`, and each user's own keys (Q10, option 2).

### The envelope

For each secret value:

1. A fresh random 256-bit **content key** encrypts the value with **AES-256-GCM** (a random 96-bit nonce), with the value's place as associated
   data: the table, the row's id and the field, so that a ciphertext copied to another row or field does not open.
2. The content key is **wrapped** for the runner role's key pair: an **X25519** exchange with a fresh ephemeral key and an **ML-KEM-768**
   encapsulation give two shared secrets, which **HKDF-SHA-256** combines, with both ciphertexts and both public keys, into the wrapping key;
   AES-256-GCM wraps the content key with it. Breaking one of the two exchanges is not enough to unwrap.
3. The stored value is one versioned record: the **format version**, the **algorithm id** (`x25519-mlkem768-hkdfsha256-aes256gcm`), the
   **key id** of the key pair, the ephemeral X25519 public key, the ML-KEM ciphertext, the wrapped content key, the nonce and the ciphertext
   with its tag. Its size is about 1.2 kB plus the value.

`SecretCipher` (record 0002, [9.2](../../phases/phase-9-service-design/9.2.md)) is the only code that builds or opens a record:
`encrypt(value, place)` needs the public key only; `decrypt(record, place)` needs the private key and exists only where it is configured.

### Who holds what

- **The API** holds the **public key** only. When a user saves a token or a key, the API checks it with its service (a call to Telegram's
  `getMe`, a minimal request of the search service and of the model), encrypts it, stores the record and a **masked hint** (the last four
  characters), and forgets the value. It never logs a request body of these routes, never returns a secret, and cannot decrypt one.
- **The runners** hold the **private key**, given to the process as a secret file of its environment, never in an image or the repository.
  A stage decrypts a secret just before the call that needs it, keeps it only in memory for that call, and never logs it.
- **Development** has its own key pair (Q33); a record of one environment does not open in the other.
- **The offline backup** of each private key is the owner's: written once when the pair is made, encrypted with a passphrase, kept outside the
  servers and the clouds of the service. Without it, a lost private key means every user enters their tokens and keys again.

### Rotation

A new key pair gets a new key id; the API takes the new public key and encrypts every new value with it; a job of the runner re-encrypts the
stored records from the old key id to the new one, in batches, each in its own short transaction; once no record names the old key id, its
private key is retired (its offline backup kept a year). The same path moves the records to a new algorithm id when the scheme changes.

### The runtime

ML-KEM-768 in Node.js's `crypto` needs **Node.js 24.7 or later**, so the service's workspaces (the API, the runner, the web app) run on
**Node.js 24 LTS**, while `packages/bot` stays on Node.js 22 until it leaves CI; the profile's runtime is changed for the new workspaces when
they are made ([10.1](../../phases/phase-10-service-foundation/10.1.md)). If that change is refused, `@noble/post-quantum`'s ML-KEM-768 behind
the same `SecretCipher` is the fallback, with its algorithm id unchanged (the format is the same).

### Each user's own keys (Q10)

- A run uses its user's keys of the search service and of the language model; the service has no key of its own for the users' bots. A bot
  cannot run until its user has saved the keys its sources and its writing need; the cabinet says so.
- **The guard before a quota is spent:** the runner counts, per key, the requests it sends in the provider's period (a day for the model, a
  month for the search), against the free tier's numbers of that provider, which are configuration (the provider changes them, [R2](../risk-register.md)).
  A run whose budget of searches and of the model's requests would pass what is left does not start, and the user is told; a key the provider
  answers as spent (a quota or a rate limit refused for the day) is marked spent until its period resets, and the runs that need it fail with
  that reason at once, without retries ([notifications](../../../product/notifications.md#for-a-user)).
- A user with a paid tier of a provider may raise the numbers of their own key in the cabinet; the service never spends on their behalf.
- The owner's bot uses the owner's keys, as a user's.

### Connections

- **TLS of the service** (Caddy, record 0006, [9.6](../../phases/phase-9-service-design/9.6.md)): X25519MLKEM768 offered by default; the
  configuration does not narrow the curves.
- **Outgoing TLS** of the API and the runner (Node.js 24 on OpenSSL 3.5) offers X25519MLKEM768 first where the server supports it.
- **SSH** to the VMs: `mlkem768x25519-sha256`, or `sntrup761x25519-sha512` where the server's OpenSSH is older; Ed25519 host and user keys,
  no new RSA key.

### The inventory of algorithms

| Where | Algorithm | Post-quantum | Review |
| ----- | --------- | ------------ | ------ |
| Secrets at rest (tokens, keys, headers) | X25519 + ML-KEM-768, HKDF-SHA-256, AES-256-GCM | hybrid | when ML-KEM's standard or Node.js's support changes |
| Sessions' refresh tokens at rest (record 0005) | AES-256-GCM with a key of the API's environment (the API must open them to refresh a session, so not the runners' envelope) | symmetric, 256-bit | – |
| TLS of the website and the API | X25519MLKEM768 key exchange; the certificate's key (ECDSA P-256 by Caddy's default) | key exchange only | the certificates, early 2027 |
| Cognito's tokens (record 0005) | RS256 signatures, AWS's keys | no | early 2027 |
| SSH to the VMs | mlkem768x25519-sha256 or sntrup761x25519-sha512; Ed25519 keys | key exchange only | – |
| The nightly backup of the store (record 0003) | `age` (1.4.0 on the server, pinned by SHA-256) to the owner's public key `age1pq1…`: ML-KEM-768 + X25519, the file in ChaCha20-Poly1305 | hybrid (an older `age1…` key would not be) | when `age` changes its recipient types |
| Outside services (Telegram, Neon, Tavily, Gemini, SES) | their TLS | theirs | – |

### Amendment: a key of a data request is bound to its origins (task [22.2](../../phases/phase-22-shared-bots/22.2.md))

A secret of a bot's data requests seals, beside its value, the **origins** it was given for (the scheme, host and port of each request that the owner gave it to), as one text in its record, so that they cannot be changed apart from the value. The runner, which alone opens a record, sends the key only to those origins, whatever version of the settings the run has, and a request that names another leaves its item out. The `origins` column of `request_secrets` is a copy for the API, which cannot open a record, to tell a page which requests a key no longer holds for; a run never goes by it. Only the owner gives a key (22.1's rule), so an editor who changes an address gets no key to it. A record kept before has no origins: the runner binds it once, when it starts, to the newest settings of its bot.

## Consequences

- **Easier:** a leak of the store or of the API's environment opens no token or key; the service pays for no user's usage; the format carries
  its own version, algorithm and key, so rotation and a change of scheme need no migration of the schema.
- **Harder:** the runtime moves to Node.js 24 for the new workspaces; the runner's private key is the one secret whose loss costs every user
  their entries; a check of a key on save makes a request to each provider; a user without keys gets no first run, which the onboarding must
  lead through.
- **Risks:** [R13](../risk-register.md) is lowered (each user's own free tier, and the guard); [R15](../risk-register.md) is lowered (only the
  runners decrypt); [R19](../risk-register.md) is new: the runner's private key is lost or leaks.
- **Done by:** the encryption ([11.2](../../phases/phase-11-bots-on-the-service/11.2.md)), the keys in the cabinet
  ([12.13](../../phases/phase-12-accounts-and-cabinet/12.13.md)), the guard in the stages ([11.5](../../phases/phase-11-bots-on-the-service/11.5.md)),
  the runtime of the workspaces ([10.1](../../phases/phase-10-service-foundation/10.1.md)).
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) names the scheme.

## Cited by

The tasks above, [R13](../risk-register.md), [R15](../risk-register.md), [R19](../risk-register.md), the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling).
