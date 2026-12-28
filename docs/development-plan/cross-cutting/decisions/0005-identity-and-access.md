[← Design records](./README.md)

# 0005 — Identity and access: one Cognito user pool, the service's own pages, Amazon SES, and roles made of a static catalog of permissions

**Status:** accepted · **Date:** 2026-12-12 · **Deciders:** the owner (accepts); written by the worker of step 1 of flow 2

## Context

The service has users who sign up with an email and a password or with Google (one user when both are linked), multi-factor sign-in as a
user's option and required of anyone who holds a role, a list of active sessions with signing out everywhere, blocking, and a waiting list
([accounts](../../../product/accounts.md)); and admins whose roles are made at run time of a fixed catalog of permissions
([administration](../../../product/administration.md#admins-roles-and-permissions)). The owner wants Amazon Cognito so that the service does not
keep the flows of passwords itself, and answered on 2026-12-10: one pool for users and admins, the roles in the service's store, multi-factor
sign-in for anyone holding a role (T10); the service's own pages through Cognito's API, Amazon SES as the sender once the domain is verified,
and Google beside email and password in 0.2.0, linked into one user (T12). Q20 gave the first permissions; Q33 a pool per environment.

What Cognito gives and asks (read from AWS's pages on 2026-12-12): the Lite and Essentials plans each have **10,000 free monthly active users**
(SAML and OIDC federation only 50; Google is a social provider); its own email sender sends **50 emails a day**; **federated sign-in with Google
must start at the pool's `/oauth2/authorize` endpoint**, so the pool needs a domain with managed login turned on even when the service draws
its own pages; TOTP multi-factor is in both plans. SES starts in a **sandbox**: verified recipients only, 200 messages a day, until AWS grants
production access on request.

## Options

**Pools (T10)**

1. **One pool** for users and admins, the roles in the service's store — one set of pages, one token to check; the admin is a user who holds a role.
2. **A pool for admins** — a second set of pages and settings for a handful of people, and an admin who is also a user has two accounts.

**Pages (T12)**

1. **Cognito's managed login** — least code; its look and languages are limited, and the site's brand and Ukrainian are not its strength.
2. **The service's own pages through Cognito's API** — the brand and both languages; the API carries the flows (sign-up, confirmation,
   sign-in with its challenges, the reset of a password).

**The sender (T12)**

1. **Cognito's own** — nothing to set up; 50 emails a day for the whole service.
2. **Amazon SES** — needs the domain verified and the sandbox left; carries the service's own emails too.

**Permissions**

1. **Cognito's groups** as roles — the roles in the token; changing a role waits for a new token, and the catalog lives in AWS.
2. **A static catalog in the code, roles in the store** — a permission is a typed constant; a role is data the admins change at once.

## Decision

One pool (T10, option 1), the service's own pages (T12, option 2), SES (T12, option 2), and the catalog in the code with the roles in the store.

### The pool

- One Cognito user pool per environment (production, development; Q33), on the **Essentials** plan, which costs nothing within 10,000
  monthly active users. Sign-in by email; the email is verified before an account is used. Cognito's own threat protection (the Plus plan) is
  not used.
- An app client with a secret, used only by the API; the authorization code grant with PKCE for Google; the access token lives **15 minutes**,
  the refresh token **62 days**: a session of the service ends at 30 days, and the token must outlive the 30 days of a deletion's window
  (below).
- The pool's domain (a custom one, `auth.<domain>`, once the domain is the service's; Cognito's prefix domain before that) has managed login
  turned on only because Google's sign-in starts there; its pages are never linked.
- The pool, its client, its domain and its triggers are made by the infrastructure as code (record 0006, [9.6](../../phases/phase-9-service-design/9.6.md)).

### The flows

- **The service's own pages** (record 0007, [9.7](../../phases/phase-9-service-design/9.7.md)) send the forms to the API, which calls Cognito:
  sign-up and its confirmation code, sign-in (`InitiateAuth`, then the multi-factor challenge), the reset of a password, the change of the
  email. The browser never holds Cognito's tokens: the API keeps them and gives the browser an `HttpOnly`, `Secure`, `SameSite=Lax` session cookie.
- **"Continue with Google"** sends the browser to the pool's `/oauth2/authorize` with `identity_provider=Google`; Cognito goes straight to
  Google and back, and returns a code to the API's callback, which exchanges it and opens the session.
- **Linking.** A pre-sign-up trigger of the pool (a small function) links a first Google sign-in to the existing user of the same **verified**
  email, so it is one user; an unverified email is never linked. The settings link Google to a signed-in user, and unlink it, through the
  API. The store keeps one user, whatever the sign-in methods.
- **Unlinking is the service's, not the pool's** (decided for 12.17 on 2026-12-15): only an administrator's call takes a link away in Cognito, and
  the API has no key of AWS. The user's record says that Google is off, the API refuses that sign-in and revokes its tokens at once, and the
  link stays in Cognito until the account is deleted. Linking again is a sign-in with Google begun from the signed-in account.
- **A password for an account made with Google** (12.17): Cognito gives a Google user no password, so the API signs a second user of the same
  email up, and the pre-sign-up trigger confirms it by the person's own access token, which the pool is asked about. The record points to the
  new user from its first sign-in; the Google user is then deleted by the same token, and the next sign-in with Google is linked. Each step
  can fail and be tried again, and every way in reaches the same record meanwhile.
  Since I-46 the API asks for **a new sign-in with the same Google account** first: it checks the pool's id token itself (the user is the session's,
  `auth_time` is at most five minutes old) and keeps the time in the session's row, which is then good for five minutes and for that session only.
- **Languages.** A custom-message trigger writes Cognito's emails (the codes) in the user's language, from the `locale` attribute.
- **The waiting list and the switches** (Q9) are the API's: a person on the waiting list has a Cognito account and signs in, and the API opens
  only the waiting list's page to them until an admin approves.

### Sessions, multi-factor sign-in and blocking

- **A session is the service's own row**: the user, the device, when it was made and last used, and Cognito's refresh token, encrypted. The
  settings list them; ending one revokes its refresh token; **signing out everywhere** revokes them all (Cognito's global sign-out) and deletes
  the rows. An access token that is still alive is refused by the API once its session row is gone.
- **The deletion of an account** (task 12.18) keeps the refresh token of the session that asked for it, encrypted with the sessions' key for the row of the
  deletion, and revokes the others. The API has no key of AWS, so the person's user at Cognito is deleted the way a person deletes their own, with an
  access token that the kept refresh token gives (`DeleteUser`), when the 30 days of the window have passed: the token is not revoked meanwhile, and
  so a session up to 30 days old has 32 of the client's 62 days left. A token that is refused or does not open leaves the user at Cognito, which is written
  down; the service's rows are erased all the same. Cancelling the deletion revokes the kept token.
- **Multi-factor sign-in** is TOTP (an authenticator app), optional in the pool and turned on by the user. Giving a role to a user without it
  leaves the admin area closed to them until they turn it on.
- **Google and multi-factor sign-in.** Cognito does not ask a federated sign-in for a second factor, so **the admin area accepts only a
  session that passed Cognito's multi-factor challenge**: an admin who signed in with Google uses the cabinet, and signs in with the password
  and the code to open the admin area.
- An admin's **reset of a user's multi-factor sign-in** is Cognito's admin call (`AdminSetUserMFAPreference`), made with an optional key of an IAM user that may call only it (task 13.11; the API holds no other key of AWS), and **sign-out everywhere** is the service's own, as the block's: every session is ended and its refresh token revoked; a **blocked** user is disabled
  in Cognito and signed out everywhere, and the API refuses their sessions.
- Many failed sign-ins on one account are counted by the API, which carries every sign-in, and told to the admins; Cognito's own lockout after
  repeated failures stays on.

### The email sender

- **Amazon SES**, in the region of the pool, sends Cognito's emails (the pool's sender set to SES) and the service's own (notifications, the
  approval of the waiting list, the trial's reminders) through the `EmailSender` port. Its domain is verified with DKIM and SPF and a MAIL FROM
  of its own; production asks AWS for production access once the domain is verified.
- Until then, and in development for good (Q33), SES stays in its sandbox and sends only to verified addresses; production's pool uses
  Cognito's own sender (50 a day) until SES is out of the sandbox.
- Bounces and complaints come back through SES's event notifications (a configuration set to SNS, and the API's route guarded by a secret) to the
  API, which writes the email log; **SES's own suppression list, set for bounces and complaints, stops the sending** to an address that bounced
  or complained (the API keeps no list of its own); "bounces or complaints rising" is an admin notification.
- The API sends with the key of an IAM user that may send from the one address and nothing else (the server is not in AWS, so it has no role), made
  with the rest of SES by the infrastructure as code ([16.7](../../phases/phase-16-service-hosting/16.7.md)).

### How the API checks a request

- The session cookie names the session row; the API checks Cognito's access token of that session against the pool's published keys (issuer,
  `token_use`, client, expiry), refreshing it when it has expired, and maps its `sub` to the service's user.
- **Permissions:** the catalog of the [product specification](../../../product/administration.md#the-catalog-of-permissions) is a typed
  constant of the `access` module, one name per permission (`users.manage`); every handler of the admin area declares the permission it needs,
  and a guard refuses the request without it. The web hides what a user may not do, but the API decides. A user's permissions are read from the
  store on each request (cached for seconds at most), so a role taken away takes effect at once.
- **Roles** are rows of the store: a name and a set of permissions, made and changed by the admins with `roles.manage`; who holds which, by
  `admins.manage`. Every change is in the audit log, and giving or taking a role is an admin notification.
- **The super-admin role** is made by a migration, holds every permission of the catalog (a new permission joins it by the same migration that
  adds it), and cannot be deleted or emptied. **The first super-admin** is the owner: a one-off command of the API gives the role to the user
  of a given email, once that user exists and has multi-factor sign-in on; it is written in the audit log. After that, only an admin with
  `admins.manage` gives roles.
- Later releases add their permissions (billing, support, referrals) to the catalog by the same migration rule.

### Amendment: the access to a bot (task [22.1](../../phases/phase-22-shared-bots/22.1.md))

A bot has its owner and may have **guests**, viewers, editors or managers ([sharing a bot](../../../product/bots.md#sharing-a-bot)); the rule is one, in the `bot-access` module, and it is checked at each request, so that an end of access holds at once.

- **Every route with `:botId` in its path names what it needs**, as the admin area's routes name a permission: `@BotNeeds(BOT_NEED.View | Edit | Manage | Owner)` (a manager has what an editor has, and the channels, tokens, keys and public page of the bot, and not the sharing, the handing over and the deleting, which are the owner's: I-233), or `Library` for the public library's own routes (the public read, the likes, the copy of a public bot), whose use case reads a public bot for anyone. A global guard (`BotAccessGuard`) reads what the signed-in user is to the bot (owner, editor, viewer, none) from the store; a route that names nothing is refused, and a test of the whole API fails for it.
- **Who has no access gets the answer of a bot that does not exist** (404); a guest who sees the bot and needs more is told so (403 `bot_access_missing`). The versions of the settings stay closed to users by `BOT_HISTORY_FOR_USERS`, guests included.
- **A guest's request is run as the owner's**: the handler gets the bot's owner (`@BotHolder()`), with the guest in `by`, so that a run, a preview or a test uses the owner's plan, keys and count of the rolling 24 hours, and a version or a run keeps the guest as its author (`bot_versions.author_user_id`, `runs.started_by`). Only the owner adds, removes and switches channels and the digest, sets tokens and keys, shares and deletes; an editor's save whose channels, addresses or modes differ is refused (`bot_channels_owner_only`), and an editor may keep a source private but not make one shared again.
- **A guest sees which channels have a token, not a character of it**; a copy that a guest makes is a bot of their own, by their plan, with no token, key, run or post, and without the feeds that the owner keeps private. The bot of a user who is blocked or being deleted is shut to its guests.

## Consequences

- **Easier:** the passwords, their reset and the multi-factor codes are Cognito's; the brand and both languages are the site's; a role changes at
  once; a second pool or another identity provider sits behind the `IdentityProvider` port.
- **Harder:** two small functions of the pool (linking, the emails' language) to keep and test; the pool's domain must exist for Google;
  the API carries the password of a sign-in on its way to Cognito, so the API's logs never hold a request body of the authentication routes.
- **Risks:** an admin's account taken over ([R15](../risk-register.md)): multi-factor sign-in required for the admin area, Google sessions kept
  out of it, sessions revocable; SES's production access refused or late: Cognito's sender carries the codes meanwhile, at 50 a day.
- The tokens Cognito signs are RSA; record 0008 ([9.8](../../phases/phase-9-service-design/9.8.md)) lists them in its inventory of algorithms.
- **Done by:** sign-up, sign-in and the sessions (phase 12: [12.2](../../phases/phase-12-accounts-and-cabinet/12.2.md),
  [12.12](../../phases/phase-12-accounts-and-cabinet/12.12.md), [12.17](../../phases/phase-12-accounts-and-cabinet/12.17.md)), the roles and
  the permissions ([13.1](../../phases/phase-13-admin-area/13.1.md)), the pool and SES as code (record 0006),
  SES's production access and the pool's sender ([16.7](../../phases/phase-16-service-hosting/16.7.md)).
- The [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling) names the identity provider and the sender.

## Cited by

The tasks above, the [product specification](../../../product/administration.md#the-catalog-of-permissions), the [stack file](../../../engineering/stack.md#1-tech-stack-and-test-tooling).
