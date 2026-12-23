[← Development plan](../../README.md)

# Phase 14 — Website: the landing page, the social project's page, testimonials, documentation, legal pages and their versions, content edited by admins, which public content is visible, analytics and the cookie notice, the maintenance mode, payment stubs, "Support us", and every page checked on a phone (36 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The public face of the service, in Ukrainian and English: what the landing page says is Q17, the social project's page Q18, the legal pages Q22,
the donation service Q23 and the maintenance mode Q24. Payments come in `0.3.0` (phase 17), so the plans and the checkout are stub pages here. Releases: `0.2.5`, and `0.2.6` (14.6, 14.10, 14.11) ([releases](../../releases.md)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [14.1](./14.1.md) | Build the landing page by Q17: its sections, the place of the intro video, links to the documentation and the social project's page, in both languages | C2 | 3 | ✅ |
| [14.2](./14.2.md) | Build the social project's page by Q18: its goal, names, cover and videos, how the service helps it, and that the service is independent of it, shown to admins only until one makes it visible | C2 | 2 | ✅ |
| [14.3](./14.3.md) | Show testimonials in a horizontal slider from a static content file, hidden while it is empty | C1 | 1 | ✅ |
| [14.4](./14.4.md) | Write the documentation pages: how to set up a bot, its criteria, its template and its channels, in both languages, from content files | C2 | 3 | ✅ |
| [14.5](./14.5.md) | Publish the privacy policy and the terms of use by Q22, linked from every page and accepted at sign-up | C2 | 2 | ✅ |
| [14.6](./14.6.md) | Turn the maintenance mode on at once or schedule it from the admin area: a scheduled one announced and cancellable until it starts, an optional time of completion, every page shows the maintenance page and the API refuses changes, the admin area excepted | C2 | 5 | ⬜ |
| [14.7](./14.7.md) | Add the stub pages of the plans and the checkout: the plans shown, the checkout says that payments come later | C1 | 2 | ✅ |
| [14.8](./14.8.md) | Add the "Support us" link to the donation service of Q23 in the header, the footer and the landing page | C1 | 1 | ✅ |
| [14.9](./14.9.md) | Check every page of the site, the cabinet and the admin area at phone width: an end-to-end pass at 375 px and the fixes it finds | C2 | 2 | ✅ |
| [14.10](./14.10.md) | Edit the website's content in the admin area: the landing's texts, the questions and answers, the testimonials and the social project's page, in both languages, without a deployment | C3 | 5 | ⬜ |
| [14.11](./14.11.md) | Version the legal pages: each version of the privacy policy, the terms and the cookie notice kept, who accepted which and when, and a new version accepted at the next sign-in | C2 | 3 | ⬜ |
| [14.12](./14.12.md) | Measure the website with Umami behind a cookie notice: the notice with its categories (essential, analytics), Umami's script on the public pages, the events of the sign-up funnel, and the analytics linked from the admin area | C2 | 3 | ✅ |
| [14.13](./14.13.md) | Publish the sitemap and `robots.txt` of the website for Google Search Console, the domain verified by the owner's DNS TXT record | C1 | 1 | ✅ |
| [14.14](./14.14.md) | Let admins choose which public content of the website is visible: a page of the admin area with a switch for each page or section, hidden content seen only by admins with a permission of its own, and the social project's page as the first | C2 | 3 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** Every public page exists in both languages and passes the end-to-end specs at phone and desktop widths; the testimonials slider is hidden while
its content file is empty and shows an entry once added; an admin turns the maintenance mode on with a time of completion, and every page but
the admin area shows it until it is turned off; the privacy policy (and the terms, by Q22) are linked from every page and accepted at sign-up; hidden content
is not found by a visitor, and an admin makes it visible and hides it again with no deployment.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
