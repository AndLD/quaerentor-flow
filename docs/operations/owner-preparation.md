# What the owner prepares for flow 6

One list, done once before [flow 6](../development-plan/flows/flow-6-service-opened-to-everyone.md) starts (the owner's decision of 2026-12-19), so that the flow does not stop for each
key. The values stay on the owner's computer in `deploy/service/.env.flow-6`, which git ignores: no agent reads it, and no value goes into the repository, an issue or a chat. When a
release needs some of them, the owner runs a command that takes them from the file.

| # | What | Where | Goes into the file as | Used by |
| - | ---- | ----- | --------------------- | ------- |
| 1 | a private channel of Telegram for tests, or one topic of a group | Telegram, New channel, Private | `COPY_TELEGRAM_CHANNEL` (its id, `-100…`; a topic as `-100…/<topic id>`) | [16.10](../development-plan/phases/phase-16-service-hosting/16.10.md) |
| 2 | a Telegram bot that posts to it, an admin of that channel who may post and delete messages | @BotFather, `/newbot` | `COPY_TELEGRAM_BOT_TOKEN` | 16.10 |
| 3 | a key of Gemini for the copy, in a Google project of its own, not the one of `0.1.1`, whose limits it would share | [Google AI Studio](https://aistudio.google.com/apikey) | `COPY_GEMINI_API_KEY` | 16.10 |
| 3b | the first key of Tavily, the one that `0.1.1` uses, so that the copy searches as `0.1.1` does; the copy is run by hand, up to about 15 times a month, to leave the credits to `0.1.1` | [Tavily](https://app.tavily.com) | `COPY_TAVILY_API_KEY` | 16.10 |
| 4 | the service's own Telegram bot, which every user will see: a name and a picture of the service, and **Bot Management Mode** on, in the bot's settings in BotFather's mini app ([Telegram](https://core.telegram.org/bots/features#managed-bots)) | @BotFather | `SERVICE_TELEGRAM_BOT_TOKEN` | [21.3](../development-plan/phases/phase-21-first-result/21.3.md), [21.10](../development-plan/phases/phase-21-first-result/21.10.md) |
| 5 | one key of Gemini for the free test runs, in another project, with no billing; more keys may follow ([R21](../development-plan/cross-cutting/risk-register.md)) | Google AI Studio | `SERVICE_GEMINI_API_KEYS` (several with commas) | [21.2](../development-plan/phases/phase-21-first-result/21.2.md) |
| 6 | a second key of Tavily in the account that is there: Tavily gives a customer one account, so its free credits of the month are shared with `0.1.1`. | [Tavily](https://app.tavily.com) | `SERVICE_TAVILY_API_KEY` | [21.8](../development-plan/phases/phase-21-first-result/21.8.md) |
| 7 | the name and the email that the legal pages show to everyone; an address made for it is better than a private one | – | `LEGAL_OPERATOR_NAME`, `LEGAL_CONTACT_EMAIL` | [14.5](../development-plan/phases/phase-14-website/14.5.md) |
| 8 | the website in Umami's cloud, on its free plan; its id is in the website's settings | [Umami](https://cloud.umami.is): Websites, Add website, then its Edit | `UMAMI_WEBSITE_ID` | [14.12](../development-plan/phases/phase-14-website/14.12.md) |
| 9 | the domain in Google Search Console, as a **Domain** property, with its TXT record added at Cloudflare; the token (the part of the record after `google-site-verification=`) may also go to the variable below, for the verification tag of the website | [Search Console](https://search.google.com/search-console) | the variable `SEARCH_CONSOLE_CODE` (optional); `SEARCH_INDEXING=on` in `production` when the domain is to be found (see the deployment guide) | [14.13](../development-plan/phases/phase-14-website/14.13.md) |

**The id of a private channel:** open it in [Telegram Web](https://web.telegram.org/a/); the end of the page's address is the id.

**The bots of 2 and 4 are two different ones,** and neither is the bot of the alarm chat or the publisher of `0.1.1`.

Not prepared here: the texts and pictures of the social project (14.2), given on 2026-12-23; the sitting in AWS (16.7), before `0.3.1`: its one list, with what to do at once and what waits for AWS's answer, is [section 12 of the sign-in guide](./identity.md#12-the-emails-through-amazon-ses-the-owners-sitting-task-167).
