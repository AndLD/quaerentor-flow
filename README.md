# Quaerentor Flow

**What you follow finds you.** Quaerentor Flow searches for what your topics ask for, writes short posts about it and publishes them in your
Telegram channels, at the times you choose.

You set up a **bot** on the website: you say what it should look for, how a post should look and when it should run. From then on the bot
searches, picks what fits, writes the post and publishes it by itself. It can follow news, but also prices, events or anything else you can
describe.

Today the service is for invited testers: a new account waits until it is let in.

## What it does

- **Follows your topics.** You name the topics, the words that bring an item in, and what you never want to see. A language model judges by
  meaning, so an item needs not use your exact words.
- **Looks where you want.** A search of the web, and the sites and news feeds you pick from a shared library or add yourself. You can also
  add lines that every post has, such as an exchange rate.
- **Writes the post your way.** You arrange its lines, emojis and styles, add a photo or a video, and see a preview. Posts are in Ukrainian
  or English.
- **Publishes to Telegram** through a Telegram bot of your own, to your channels, and can delete each post some days later.
- **Runs when you say**, every day at your times and in your time zone. You can also run it now, ask for a preview that is sent nowhere, or
  pause it.
- **Shows what happened.** Every run lists what it found, what it kept and why the rest was left out. A post can be taken down or sent again.
- **Protects your account.** Sign in with email and password or with Google, add a code from an authenticator app, download your data or
  delete your account. Your tokens and keys are stored encrypted.

Each user works with their own keys: a free key of Google Gemini (the language model) and, for the web search, of Tavily. The website is in
Ukrainian and English. The people who run the service have their own pages to look after users, their limits, the bots and the sign-up.

## What is planned, not built yet

- notifications on the website and by email;
- a first post to look at before you bring any key or channel;
- the public website with its help pages, and more tools for the people who run the service;
- Russian as a third language;
- paid plans, sharing a bot with another person, and a way to report a problem;
- a referral program. Other social networks may come later.

## Where it runs

On one rented server at Amazon Web Services in Frankfurt, at <https://quaerentor.com>; the users' files and the backups are in Oracle's storage. The data is kept in a database at Neon, and Amazon Cognito
handles the sign-in. The first version, a single bot for one channel, still runs on its own until that channel moves to the service.

## What it is built with

| Part | What it does here |
| ---- | ----------------- |
| TypeScript and Node.js | the language of the whole project, and what runs it |
| Next.js | the website |
| NestJS | the server behind the website, and the workers that run the bots |
| PostgreSQL | keeps the accounts, the bots and their posts |
| Redis | the queue of the work that waits |
| Caddy | receives visitors over a secure connection (HTTPS) |
| Amazon Cognito | the sign-in |
| Google Gemini | picks what belongs in a post and writes it |
| Tavily, Google News and news feeds | where the items are found |
| Podman | runs the parts of the service on the server |
| Terraform | creates the server and the cloud resources |
| GitHub Actions | tests every change and puts it on the server |

## For developers

- [Start the service on your machine and work on the code](./docs/engineering/development.md).
- [The server of the service](./docs/operations/service-deployment.md).
- [The first version](./docs/operations/first-version.md): run it and set up its bots.
- [The readers of a bot](./docs/operations/readers.md): how an admin invites a person to get posts in Telegram, and what to do when they do not come.
- [What the product is, in full](./docs/product/README.md), and [the development plan](./docs/development-plan/README.md).
- [The rules for agents and people](./AGENTS.md).

## Who develops it

[AndLD on GitHub](https://github.com/AndLD).
