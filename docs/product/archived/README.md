[← Product specification](../README.md)

# Archive

The owner's original material, kept as it was written and no longer maintained. The [product specification](../README.md) is its decided
form; where the two differ, the specification holds.

| Item | What it holds |
| ---- | ------------- |
| [Initial product requirements](./initial-product-requirements/README.md) | the owner's original requirement files: the task, the versions, the search criteria and the topics |
| [draft-post-template.html](./draft-post-template.html) | the owner's draft of a Telegram post (2026-12-03), in Telegram HTML (`parse_mode` HTML): the look of a post |
| [draft-release-0.2.0-0.4.0.txt](./draft-release-0.2.0-0.4.0.txt) | the owner's draft of releases `0.2.0` to `0.4.0` (2026-12-09): the service for many users, its website and admin area, payments, support, a development environment and a referral program; its open points are the questions Q9–Q35 |
| [design](./design/quaerentor_flow.txt) | the owner's brand material (2026-12-11): the palette, the gradient, the light and dark themes, the status colours and the fonts of Quaerentor Flow ([quaerentor_flow.txt](./design/quaerentor_flow.txt)); the initial logo ([logo_1024.png](./design/logo/initial/logo_1024.png)) and the favicons made from it for Next.js (`favicon-for-app.zip` for `src/app`, `favicon-for-public.zip` for `public`, as [the generator's steps](./design/logo/favicon-setup-instruction.png) say) |
| [social_project_page_content](./social_project_page_content/README.txt) | the owner's material for the page of the social project "Люди Дії" (2026-12-23): its names, links, cover, ten-second intro video, the organisation's logo, and the transcription of the video about it |

## The draft of a post

The draft shows **how a post looks**: the header with the date and the weekday, the short summary at the top, a bold heading with an icon per
topic, each topic's items in a collapsed quote, an emoji at the start of each item, the source as the link, the highlighted numbers and dates,
and the footer. One thing the owner wants is not in it: an **empty line between two news items**.

The draft does **not** show which news a post holds. Its news items are a real day's, picked by hand, and some of them would not pass the
[search criteria](../search.md#search-criteria): the summary at its top speaks of attacks, the dead and power outages, which the excluded
words of `packages/bot/config/search-criteria.json` (shelling and alerts, the front and the fighting) keep out of a post. What a post holds
follows the search criteria, never the draft.
