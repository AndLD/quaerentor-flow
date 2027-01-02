# The backend modules

One folder per bounded context of [record 0002](../../docs/development-plan/cross-cutting/decisions/0002-architecture-of-the-service.md).
A context with rules of its own has the layers `domain`, `application`, `infrastructure` and `interfaces`. A module's public entry is its
`index.ts`; another module or an app imports only that (`@quaerentor/modules/<module>`). The boundaries are held by
`npm run check:boundaries` ([the rules](../../dependency-cruiser.service.cjs)).

| Module                                             | What it holds                                                                                                   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [`access`](./src/access)                           | roles made of permissions, the admins, and the guard of each admin endpoint                                     |
| [`account-data`](./src/account-data)               | the export of a person's data, and the deletion of the account after a waiting time                             |
| [`accounts`](./src/accounts)                       | sign-up, sign-in and sessions, settings, security, the avatar and the user's API keys                           |
| [`admin-bots`](./src/admin-bots)                   | the admins' view and control of every bot and run                                                               |
| [`admin-data-requests`](./src/admin-data-requests) | the admins' view of the users' data requests, and the block list of domains                                     |
| [`admin-operations`](./src/admin-operations)       | the admins' page of the queues and their failed jobs, and the runner groups with the move of a bot between them |
| [`admin-signup`](./src/admin-signup)               | the admins' switches of the sign-up, its cap and the waiting list                                               |
| [`admin-users`](./src/admin-users)                 | the admins' list of users: block, unblock and limits                                                            |
| [`user-tags`](./src/user-tags)                     | the tags the admins put on users, and the port that other modules read them through                             |
| [`bots`](./src/bots)                               | a user's bot: its configuration and versions, its channels and their tokens, its schedule                       |
| [`database`](./src/database)                       | the database client, the migrations and the check of the schema's version                                       |
| [`http`](./src/http)                               | HTTP statuses, and retries with a growing wait                                                                  |
| [`library`](./src/library)                         | the shared sources and outlets, their feeds, and a user's own                                                   |
| [`logging`](./src/logging)                         | the logger, and how an error is written to it                                                                   |
| [`migration`](./src/migration)                     | the move of the first version's data into the owner's bot                                                       |
| [`nest`](./src/nest)                               | what the Nest.js composition shares: tokens and the check of a request by its schema                            |
| [`notifications`](./src/notifications)             | the notifications: not built yet                                                                                |
| [`operations`](./src/operations)                   | the runners' health and the queues' failed jobs in the admin area: not built yet                                |
| [`plans`](./src/plans)                             | the limits of the plans, and the use counted against them                                                       |
| [`publishing`](./src/publishing)                   | the sending of a post to its channels, what was sent, and the deletion after the retention period               |
| [`queue`](./src/queue)                             | the queue of jobs on Redis, and one in memory for tests                                                         |
| [`runs`](./src/runs)                               | a bot's runs: their stages, schedule and fate                                                                   |
| [`search`](./src/search)                           | the search of the sources and the data requests, and the choice of the items                                    |
| [`secrets`](./src/secrets)                         | the encryption of tokens and keys                                                                               |
| [`site`](./src/site)                               | the maintenance mode of the website                                                                             |
| [`writing`](./src/writing)                         | the writing of a post by the language model and its template                                                    |

`src/generated` is the database client that `npm run generate -w packages/modules` writes; it is no module.
