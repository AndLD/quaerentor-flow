# Quaerentor Flow

## Running the process

The process is the workspace `packages/bot` (Node.js 22; the rest of the repository needs Node.js 24.7 or later, which `nvm use` picks from `.nvmrc`). It reads its configuration from the environment: every variable, its example value
and its default are in [`.env.example`](.env.example). Each environment keeps its values in its own file at the root, which Git ignores:

- `.env.development` for the process on your machine: copy `.env.example` to it and fill in the real values, with the database `news-bot` in `MONGODB_URI`;
- `.env.production` for the process on the VM, with the database `news-bot_prod`: the [deployment guide](docs/operations/deployment.md#5-the-environment-file)
  copies it to the VM and into the GitHub environment `production`.

The two files replace the old `.env`: delete it once both work. The two environments share the Telegram bots for now, so only one of them runs
at a time (stop the hosted one before you start yours). A missing file stops the start with an error that names the file; a missing or invalid
variable stops it with an error that names the variable, never its value.

```bash
npm ci && npm run build -w packages/bot
npm run start:development
```

The process stops cleanly on SIGTERM or SIGINT. It logs JSON lines to standard output and never logs a token, a key or a connection string.

## Setting up the bots, the channels and the admin chat

Do this once, before the first start. You need a Telegram account, a Telegram channel (a test one first), and a private group for the administrators.
The values you collect go into the file of the environment, `.env.development` or `.env.production` (see [`.env.example`](.env.example)); a token is a secret, so never paste it into the repository, an issue or a chat.

1. **Create the two bots** in Telegram with [@BotFather](https://t.me/BotFather): send `/newbot` twice, with a name and a username that ends in `bot`
   for each. Keep the token BotFather answers with.
   - the **publisher bot** posts the digests: its token is `PUBLISHER_BOT_TOKEN`;
   - the **admin bot** answers the administrators: its token is `ADMIN_BOT_TOKEN`. The two tokens must differ.
2. **Make the publisher bot an administrator of each channel.** In the channel: *Administrators* → *Add Administrator* → pick the publisher bot, and
   turn on **Post messages** and **Delete Messages of Others** (the bot deletes the posts after the retention period and when an administrator
   takes one down). Leave the other rights off.
3. **Name the channels** in `TELEGRAM_CHANNELS`, separated by commas: `@username` for a public channel, or the numeric id `-100…` for a private one.
   Every post goes to every channel listed. To find the id of a private channel, make the publisher bot an
   administrator, post any message in the channel, and read its `channel_post` → `chat` → `id` from
   `https://api.telegram.org/bot<PUBLISHER_BOT_TOKEN>/getUpdates` in a browser (the publisher bot never polls, so nothing else reads them).
   To post into one **topic of a forum group**, write the group's id, a slash and the topic's id: `-1001234567890/42`. Copy the link of any
   message in the topic (`https://t.me/c/1234567890/42/100`): the group's id is `-100` followed by the first number, and the topic's id is the
   second. Leave the topic out for the General topic. The publisher bot must be an administrator of the group with the same two rights.
4. **Create the admin chat**: a private Telegram group. Add the admin bot to it and make it an administrator of the group (the bot asks Telegram
   who is a member of the chat, and Telegram answers that question reliably only for an administrator). Whoever is in the group is an
   administrator of the bot; remove a person from the group to end it. Everyone else is ignored.
5. **Give the admin chat id** as `ADMIN_CHAT_ID`: a negative number, `-100…` for a supergroup. Send any message in the group, then read the
   `chat` → `id` of it from `https://api.telegram.org/bot<ADMIN_BOT_TOKEN>/getUpdates` (the process must not be running, because only one reader
   gets the updates), or forward a message of the group to [@getidsbot](https://t.me/getidsbot).
6. **Fill the other values**: `MONGODB_URI` (the connection string of the hosted MongoDB), `TAVILY_API_KEY` and `GEMINI_API_KEY` (the free-tier
   keys of Tavily and Google AI Studio), and the optional ones of `.env.example` (`GEMINI_FALLBACK_MODEL`, the model asked when the first is overloaded, `SEARCH_SCHEDULE`, `NEWS_LIMIT`, `RETENTION_DAYS`, …).
7. **Start the process** as above and check it. In the admin chat send `/start`: the admin bot answers in Ukrainian; `/help` lists its commands
   (`/stats`, `/runs`, `/breakdown [run id]`, `/channels`, `/posts`, `/delete <post id>`, `/pause`, `/resume`, `/run`, `/schedule`, `/sources`, `/source on|off|reset <id>`). A person outside the group gets no answer.
   The first digest comes at the next time of `SEARCH_SCHEDULE`; to see one at once on a test channel, send `/run`. `/pause` stops the
   scheduled runs until `/resume`, a restart included.

If a start fails, the log names the variable (never its value). If a post does not appear in a channel, `/channels` shows what was published
and what missed, and the log says why (usually the publisher bot is not an administrator of that channel, or has no right to post).

## The files the owner edits

Five JSON files, read at the start; the variables `SEARCH_CRITERIA_FILE`, `TOPICS_FILE`, `POST_TEMPLATE_FILE`, `LANGUAGE_RULES_FILE` and `SOURCES_FILE` give their paths, and
a relative path is read from the folder `packages/bot`. The first version's files are in [`packages/bot/config/`](./packages/bot/config).
An invalid file stops the start with an error that names the file and the field. A change takes effect at the next start: restart the process
(or the container) after you edit a file.

**The schedule** is not a file: it is `SEARCH_SCHEDULE` of the environment, the times of day of the search runs as `HH:MM` in Kyiv time, separated by
commas (default `07:00,16:00`), with `LOOK_BACK_HOURS` (how far back a run looks for news) and `NEWS_LIMIT` (the most items one post lists).
The admin bot changes the times without a restart: `/schedule` shows them, `/schedule 07:00,16:00` sets them (kept in the store, over a restart
too, and taking precedence over `SEARCH_SCHEDULE`), and `/schedule reset` brings `SEARCH_SCHEDULE` back.

**The record of the candidates** is not a file either: each search run stores every candidate it found and what became of it in the collection
`candidates`, and `/breakdown` (the last run) or `/breakdown <run id>` (the ids are in `/runs`) shows the counts by topic, and `/breakdown help` explains them. `RECORD_CANDIDATES`
(default `true`) switches it; `CANDIDATES_CLEANUP_ENABLED` (default `false`) deletes, at the end of each run, the records older than
`CANDIDATES_CLEANUP_DAYS` (default 30). A record is about 1 KB and a run about 60 of them.

- **Topic list** (`topics.json`): `topics`, in the order a post shows them, each with an `id` (lower-case letters, digits and hyphens),
  the `name` a post shows, its optional `icon` and `note` (shown after the topic's heading) and, for a topic a post shows in parts, its
  `parts` (each an `id` and a `name`). A topic without parts may have `fixedItems`, lines filled by an API or a search
  ([fixed items](./docs/product/publishing.md#fixed-items)); a fixed item's optional `weekdays` (`mon`, `tue`, `wed`, `thu`, `fri`, `sat`,
  `sun`, each once) are the days it is filled on, by the post's date in Kyiv time; without it, every day.
- **Search criteria** (`search-criteria.json`): the geographic `scope`; `include`, the words of each topic of the list (`topicId`, and
  `partId` for each part of a topic in parts), every topic and part once; `exclude`, groups of words (`group`, `words`) that exclude an
  item about them, judged by meaning.
- **Template** (`post-template.json`): the lines `header`, the optional `subheader` under it, the optional `summary` (the label, with no
  placeholder, before the short summary the language model writes at the top of the post; no summary without it), `topic`, the optional `topicNote`,
  `topicPart` and `item`, and `footer`, a list of lines (none by default). Each line is a `text`, a `style` (`plain`, `bold`, `italic`,
  `underline` or `spoiler`) and, optionally, `upperCase: true` to write it in capitals. A text may hold placeholders: `{date}` and
  `{weekday}` of the post, `{since}` and `{until}`, the two ends of the time window of its run (each a time, with its date unless both ends
  fall on the day of the post), and `{fromTime}` and `{fromDate}`, where that window starts (all in Kyiv time), in the header, the line under
  it and the footer, `{icon}` and `{name}` in a topic, `{note}` in its note, `{name}` in a part,
  `{emoji}`, `{title}`, `{source}`, `{summary}` and `{time}` (when the news was published, in Kyiv time; a fixed item's line leaves it out,
  with the parentheses around it) in an item; the item's `linked` (`title` or `source`) makes that placeholder the link
  to the news, and its `emoji` is the emoji an item shows when the language model writes none for it. A post shows each topic's heading, then its items in one collapsed quote,
  a line each with no empty line between two items or two topics, and for a topic in parts each part's name before its items. The optional `media` (`kind` `photo`
  or `video`, and an `https` `url`) is sent before the text of every post.
  One line of the footer may hold `{generated}`, a text the language model writes anew for every post. Such a line needs a `prompt`, what
  to write, in your own words (in Ukrainian: the text, its tone, what to leave out), and a `fallback`, the fixed words shown when there is no
  usable text; its optional `maxLength` is the most characters of the text (150 by default, at most 1000). To change the words at the end of
  the posts, edit the `prompt` and restart; the model is also given the date, the weekday and the texts of the last 30 posts, so the prompt need
  not ask for a new text each time. The `prompt` may name the moment of the post in Kyiv time, filled before the model is asked: `{weekday}`,
  `{date}`, `{time}` and `{partOfDay}` (`ранок` from 05:00, `день` from 12:00, `вечір` from 17:00, `ніч` from 22:00), so the words can fit
  the morning or the evening; any other placeholder in a prompt stops the start. To have fixed words instead, write them in the `text` and remove `prompt`, `fallback` and `maxLength`:

  ```json
  { "text": "💬 {generated}", "style": "spoiler", "prompt": "Напиши читачам одне коротке речення добрих слів, без новин і без емодзі.", "fallback": "Бережіть себе", "maxLength": 150 }
  ```
- **Language rules** (`language-rules.json`): `nonUkrainianLetters`, the letters a Ukrainian post must not hold (each one letter), and the
  optional `notes`, sentences added to the instruction of the model that checks the post's language.
- **Sources** (`sources.json`): `sources`, the sources of the search, each with an `id` (lower-case letters, digits and hyphens), its `kind`
  (`tavily`, `google-news-rss` or `rss`), `enabled`, `maxCandidates` (the most candidates it gives a run, shared evenly by the queries) and the
  settings of its kind (Tavily: `searchesPerRun`, its budget of searches a run, 12, and the optional `domains` and `language`; Google News'
  RSS feed: `searchesPerRun`, its `edition` `hl`, `gl` and `ceid`, `uk`, `UA` and `UA:uk` for the Ukrainian one, and the optional
  `requestSpacingMs`, 2000, between two requests); and `blocked`, domains such as `example.com` that no source ever uses. The Google News
  source is shipped switched off: `/source on google-news` switches it on. The outlets' feeds (`rss`) have no budget of searches: their
  `feeds` list each outlet's `domain` and its feed's `url` (RSS 2.0 or Atom); shipped switched off, `/source on rss` switches them on.
  Every enabled source answers every query of a run, and each item keeps the ids of the sources that found it. `/sources` lists them;
  `/source off <id>` and `/source on <id>` switch one over the file without a restart (kept in the store), and `/source reset <id>` brings
  the file's value back. A source that fails is named in the answer to `/run` and in `/breakdown`, and the run goes on with the others.
  The optional `outlets` set the outlets the runs find from the news they keep: `minKeptRuns` (3), in how many runs one must be kept,
  `maxAdded` (30), the most added, `findFeeds` (true), whether a new one's feed is looked for, and `neverAdd` (shipped with `ukr.net`),
  domains never made an outlet. An outlet is a registrable domain: its subdomains count for it. Tavily prefers the owner's `domains` and
  the active outlets, and the `rss` source reads their feeds; `/outlets` lists them and `/outlet off <domain>` switches one off.
  **How the feeds are found:** the bot reads the outlet's homepage for links to a feed and tries the usual addresses, takes a Ukrainian one,
  and asks again once a week while an outlet has none or its feed fails. `/feeds` shows them all, `/feeds find` searches now, and
  `/feeds add <address>` or `/feeds remove <domain>` change one with no release.

## Running the service (in development)

The service for many users ([record 0002](docs/development-plan/cross-cutting/decisions/0002-architecture-of-the-service.md)) is being built beside the
process above. One command builds and starts all of it on your machine: the web app, the API, the runner, PostgreSQL, Redis and Caddy
([deploy/service/compose.yaml](deploy/service/compose.yaml)), under Docker or Podman. The process of `packages/bot` need not be stopped: they share
nothing.

```bash
npm run stack:up
```

With Podman (`podman compose`, or `podman-compose`), run the same file:

```bash
podman compose -f deploy/service/compose.yaml up -d --build
```

The website is then at <http://localhost:8080> (its API under `/api`); `HTTP_PORT` changes the port. Stop it with `npm run stack:down`, or
`podman compose -f deploy/service/compose.yaml down`; add `-v` to also delete its data.

Every value has a default for this machine. To change one, copy the example file of the service to `.env` beside it (git ignores it):
`apps/api/.env.example`, `apps/runner/.env.example` and `apps/web/.env.example` list them. `POSTGRES_PASSWORD` and `REDIS_PASSWORD` are read from your shell.

Signing in needs a user pool of Amazon Cognito: [the guide of the sign-in](docs/operations/identity.md) makes one, connects the API to it, and leads
to the first sign-up. Without one everything starts, and no one can sign in.

On a server the service has HTTPS on its own domain: [the guide of the service](docs/operations/service-deployment.md).

### The keys of the secrets

A bot's Telegram token and a user's keys are kept encrypted ([record 0008](docs/development-plan/cross-cutting/decisions/0008-secrets-and-costs-of-users-bots.md)):
the API holds the public key (`SECRETS_PUBLIC_KEY`) and only encrypts, the runners hold the private key and open what they need. Each
environment has its own key pair, made once with Node.js 24.7 or later after `npm run build`:

```bash
node -e "import('@quaerentor/modules/secrets').then(({ generateSecretKeyPair }) => console.log(generateSecretKeyPair('2026-12')))"
```

The public key goes to the API's environment; the private key to the runners' only, and its backup, encrypted with a passphrase, stays with
the owner outside the servers. A new pair gets a new id: the runners keep the old private key beside the new one until every record has
moved to the new id.

## Working on this repository

- The rules for agents and people: [AGENTS.md](./AGENTS.md).
- Every value of the harness: the [project profile](./docs/profile.md), generated from `harness-profile.json`.
- The development plan: the [plan index](./docs/development-plan/README.md).
- The harness is a copy of the framework in `harness/`, recorded in `harness.lock.json`. `npm run docs:check` runs every check of the
  framework, and `npm run harness -- sync --local` regenerates the managed files after a change of the profile file.
