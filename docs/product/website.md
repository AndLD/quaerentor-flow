[← Product specification](./README.md)

# The website

The public pages of the service, its look, its languages, its maintenance mode and its legal pages. The signed-in parts are the
[cabinet](./accounts.md#the-cabinet) and the [admin area](./administration.md).

## Languages, look and devices

- The website is in **Ukrainian, English, Russian, French, German and Polish**, every page of it, the cabinet and the admin area included; more languages are in the
  [backlog](./backlog.md). **Ukrainian is the first version:** the website opens in it for a browser set to Russian, with the switch of the language in
  sight, and the other languages are no larger than it. Russian opens by the person's own choice only (the switch, the settings, or an address with
  `/ru`), and is kept then. The legal pages in Russian are a translation of the first version, not a new version: they say that the Ukrainian version
  counts, and ask nobody to accept anything again. What an admin edits (the texts, the questions, the testimonials, the notices, the intro video's languages and the texts and summary of a new
  version of a legal page) is written in each language of the website: Ukrainian and English are asked for, and each of the others is optional. A person
  reads the language that has a text, else one by the order of the service, never an empty page: English, then Ukrainian for French, German and Polish; Ukrainian, then English for Russian;
  English for Ukrainian, and Ukrainian for English. A text that is stored is never changed by a language being added, and a legal text that is stored is never changed at all.
- **French, German and Polish** (offered since `0.2.9`, phase 26): the website and the bots have one list
  of six languages (`BOT_LANGUAGE` of the contracts, `LOCALES` of the web), and every table by language holds all six or the typecheck fails. All six are offered to everyone
  (the switch, the address, the sitemap, the settings, the sign-up, and a bot's language). `PREVIEW_LANGUAGES` of the contracts is **empty**: a language added later goes into it while its texts are
  written, and is then offered to nobody, neither on the website nor for a bot, except where `PREVIEW_LANGUAGES` (the API and the runner) and `NEXT_PUBLIC_PREVIEW_LANGUAGES` (the web, at its build)
  are `true`, as in the development; a table of such a language may then have a named gap that says English. A text that an admin wrote in no language of a person's shows
  English, then Ukrainian for French, German and Polish (Russian shows Ukrainian first, as it always did). A browser set to French, German or Polish opens the website in it, as one
  set to English does; Ukrainian still opens for a browser set to Ukrainian or Russian. **No person has read the three translations yet** (the owner reads them at the acceptance, 16.9). Their words are in the [translation glossary](./translation-glossary.md).
  **Polish is written**: the messages, the five pages of the documentation, the three legal pages (the same version as the Ukrainian ones, saying that the Ukrainian counts), the sample posts, the names of the content catalog and the emoji,
  the emails, the replies of the two Telegram bots and the emails of the codes; a person who reads it is addressed as «Ty» or with no pronoun, and no person has read it yet: the owner, or a person they trust, reads it at the acceptance.
- Every page works on a phone, a tablet and a computer.
- The words of the website are not selected by a press that slips: menus, buttons, headings, labels and statuses cannot be selected. What a person
  may copy can: fields, a user's data (names, emails, addresses, what a bot is set up with), the preview and the items of a run, errors and the
  key of the authenticator app.
- **The brand.** The service is called **Quaerentor Flow** (the owner's answer, 2026-12-12); its domain is the name without "flow". The palette, its gradient,
  the light and dark themes, the status colours, the fonts and the logo are the owner's [brand material](./archived/design/quaerentor_flow.txt)
  with the [initial logo](./archived/design/logo/initial/logo_1024.png) and its favicons. The logo stays a picture with a transparent
  background: there is no vector version, since its gradients break when traced.
- **The domain.** Production runs on a free `eu.org` domain for the long term; until that one is granted it is on `quaerentor.dpdns.org`, a free
  name of DigitalPlat (since 2026-12-18), and a bought `.com` only if both fail. A move from one domain to the other moves the certificates, the sign-in's return addresses and the links.

## The pages

- **The landing page,** in this order: the promise in one line with the intro video of the page's language ([below](#the-intro-video)); how it works in
  three steps; the examples: the real bots that an admin marked, as cards of the [bots library](./bots-library.md#on-the-landing-page), and then samples of posts written by hand on several subjects (news, prices, tickets), each of which an admin can hide (the section is not on the page when every sample is hidden and no bot is marked); the features; the plans; the testimonials (hidden while
  there are none); questions and answers; links to the documentation and to the page of the social project; "Support us"; and the footer with
  the legal pages.
  Its main button follows the switches of the [sign-up](./accounts.md#signing-up): "Join the waiting list" while the list is on or the cap is reached, with a line on
  what happens then; "Sign up" when accounts open by themselves; and no button when the sign-up is off. It changes with the switches, with no deployment.
  The testimonials are a horizontal slider of cards (the name, the photo if there is one, and the words, in the page's language), read from a content
  file that a pull request edits (`apps/web/src/content/testimonials.json`); the section is not on the page while the file is empty.
- **The page of the social project** "Люди Дії" ("People of Action"), at `/social-project`: what the project is, its cover and videos, and how the service helps it, with services and not with money. It says that
  Quaerentor Flow is an independent project, and asks nothing of the visitor. It is [hidden](#what-is-visible) until an admin makes it visible (Q18).
  The page, in every language of the website: what the project is and who runs it (from the transcription of the project's own video, and no more), the cover shown whole, the ten-second intro video (it plays only when the visitor starts it), the two-minute video
  on YouTube with its speaker named and linked (the two videos side by side from a tablet's width, each title above its own player so that both begin at the same height, and one under the other on a phone), how the service helps (a block of its own, one item for now: a daily digest of the main Ukrainian news for the project's Telegram, named with no link, Q18), one line that Quaerentor Flow is independent, and the links to the organisation's website and social media, where the project's posts and videos come out.
  **Nothing of YouTube loads before the visitor presses play**: the poster is a file of ours, the press loads the player from the host without cookies (`youtube-nocookie.com`), and the notice beside the poster says what the press loads; the [privacy policy](#the-legal-pages) says the same.
- **The documentation:** how to set up a bot, configure it and connect its destinations, at `/docs`: an index and five pages in the order to read them (setting up
  a first bot, its search criteria, the template of its posts, its channels, and [the bots library](./bots-library.md#in-the-rest-of-the-service): copying a bot and publishing one), each with the navigation of the pages and a link to the next. Each page is a content file per language
  in `apps/web/src/content/docs` that a pull request edits; a unit test holds that every language says the same and that the pages name the words the cabinet shows.
- **The pricing page** ([plans](./plans-and-limits.md#the-plans)), at `/plans`, with the checkout at `/checkout`: until the payments of phase 17 they are stub pages. The plans page shows the plans with the limits the service defines for each; the checkout says that payments come later and takes none.
- **The header of the website** (every public page; the account pages, the cabinet and the admin area keep theirs): the brand, then the navigation in the middle, then the language, "Support us" and the ways in on the right.
  - **The navigation** has four entries in this order: **Services**, a menu of **How it works** and **Use cases**, which open the landing page at those sections (`/#how`, `/#examples`, from any page, the heading in sight), and, apart from them by a line and last, **The social project**; **Pricing**, the [plans](./plans-and-limits.md#the-plans) page (`/plans`); **Bots library**; and **Documentation** (`/docs`). "Use cases" is in the menu only while the landing page has that section (a marked bot, or a sample that is not hidden).
  - **What is hidden stays hidden** ([what is visible](#what-is-visible)): the entries of the bots library and of the social project are in the navigation only for the visitors who may open those pages, and their words and addresses are in nothing that is sent to the browser of the others, a closed menu's texts included; the server writes the entries and the browser gets only those.
  - **The ways in:** a visitor sees "Sign in" and "Sign up", neither the primary button (that is the main button of the landing page's first screen); a person who is signed in sees "Cabinet" and not the two (a house icon alone below 640 pixels, named for a screen reader and as a tip, since "Persönlicher Bereich" does not fit the row); while the [sign-up](./accounts.md#signing-up) is closed there is no "Sign up". The language is a select as before.
  - **On a phone** (below 768 pixels) the navigation is one menu button with the same entries; the header stays one row at 360 pixels in the six languages: below 640 pixels the brand is its logo alone, and "Sign up" and "Support us", which the row has no room for, are entries of the menu beside the language and "Sign in", which stay in the row. Both menus open and move by the keyboard, tell a screen reader whether they are open, and mark the entry of the open page as the current one.
- **"Support us":** a link to the Ko-fi page of the project, in the header (in the menu on a phone), the footer and a closing section of the landing page, shown once its address is set: the web server reads the setting `SUPPORT_URL` at every request, and with it empty the link is nowhere.
- **The admins edit the words of the website** with `content.manage`, in the admin area and with no deployment, in each language (and choose which of the landing page's three samples are shown, a box for each, in the same page; each change is in the audit log): every text of the landing page (and the lead under the service's name), the **questions and answers** (a list: added, removed, moved; each folds and opens by its question, and all are folded when the page opens, except a question just added and one whose field the save refuses, which are open; moving and removing work on folded ones), the **testimonials** (a list, each with a name, words and an optional photo) and the texts of the social project's page. The testimonials are gathered by the owner in person, not by the website.
  - What an admin has not set shows the texts the service ships with: a text left blank, or equal to the shipped one, is the shipped one; "back to the shipped questions" and "back to the content file" drop a saved list, and the testimonials of the content file (`apps/web/src/content/testimonials.json`) show again.
  - A text is plain words: a visitor never gets markup from it. A text may hold no `<` or `>` and no brace except the placeholder the shipped text has (`{date}`), and is at most 2000 characters on one line; a question at most 300, up to 30 questions and 30 testimonials.
  - A change shows at once: the server keeps the landing page's words for a minute and ends that copy at each save. A photo is a small square JPEG that the admin's browser makes of the chosen picture; it is kept in the file storage, served from the service's own domain, and deleted when no testimonial keeps it.
  - The social project's texts are told by the API only to those who may open that page ([what is visible](#what-is-visible)): hidden, they are as hidden as the page. Every change is in the audit log by the keys it set, never by its words.
- **For search engines** the website publishes a sitemap (each public page in each language, naming the others) and a `robots.txt` that keeps
  them out of the cabinet, the admin area and the pages of the accounts; its domain is verified with Google's Search Console. Both are on only while
  the deployment says so (`SEARCH_INDEXING`): otherwise `robots.txt` disallows everything and the sitemap is empty, which is how the development
  environment is closed to them ([environments](./README.md#environments)).

### The intro video

- **An admin uploads it** ([administration](./administration.md)), for each language of the website, and **one video may serve several languages**; a language shows **one video at most**, and a language with none shows the picture and its caption, as the page did before there was a video. A video is an MP4 (H.264) or a WebM of up to 100 MB and an hour, with a poster, and with subtitles in any language that has them (WebVTT, optional).
- **On the landing page** the player has a shape for **a computer and a tablet** (a page from the breakpoint `sm` on) and one for **a phone** (a page below it; a phone on its side has the computer's), each one of **horizontal (16:9), vertical (9:16) or square (1:1)**, as an admin chose for the video ([administration](./administration.md)). **What nobody chose is worked out:** on a computer the player is horizontal, whatever the video is; on a phone it is the one of the three that is nearest to the video's shape (vertical for 9:16, square for 1:1, horizontal for 16:9 and where the shape is not known, and 4:5 is square, while 4:3 and 3:4, as near the square as the horizontal or the vertical, take the one that is not square). One function does it, which the landing page and the admin's form share, so that what the form says is what the page has; only a choice that an admin made is kept, so a video that was kept before needs nothing, and a file that is replaced by one of another shape gets the right player by itself, unless an admin chose. **The video is never cut:** in a player of another shape it has black sides or bands, as the poster does. The player is **never taller than the screen shows beneath the page's header**, its controls included, on a computer too, so a vertical or a square one is narrower than the page on a short screen (and at most 42rem wide, as the wide one always was), and it is in the middle. Both shapes are in the page's first HTML, so that nothing moves when the poster comes, when the video starts or at the width where one takes the place of the other. The shape of the video (width and height) is read by the admin's browser when it opens the file and is kept with the video; a video kept before has the shape of its poster, and where none can be told it is taken as 16:9. The admin area says the shape of each video beside its length and size. A language with a video shows its **poster and a button to play**, the poster **whole and in its own proportions** (a vertical one, a square or a 4:3 as well) with its empty sides in the black of the player, and the same in the previews of the admin area; **nothing of the video loads before the press**, and then it plays in the page with the browser's own controls and the subtitles of the page's language. A change shows within a minute (the landing page's other words are kept for as long), and at once after a save.
- **The files are the service's own** (record 0006): they are kept in its file storage and served from its own domain, a video by ranges (the players ask for them, and Safari plays nothing without them), under a new name at each upload so that a browser keeps them. Only a file of a video of the list is served, to anyone; a deleted video is gone from the website at once and its files from the storage.

## What is visible

- Some public pages, or sections of a page, can be **hidden**: an admin with `content.visibility` makes each visible or hides it, at once and with no deployment. The list of what can be hidden is fixed by the
  service; its first entry is the page of the social project, and the bots library (its page and the page of each public bot under it, [the bots library](./bots-library.md#the-public-page-of-a-bot)) is the second. New content of the list is hidden until an admin makes it visible, and content whose state cannot be read is hidden.
- To a visitor, hidden content does not exist: its page is not found (the same page as for an address that nothing serves), no link, card or sitemap names it, the public API does not list it, and its pictures and videos are not served, by their own address either.
- An admin with `content.preview` sees it at its address, under a notice that visitors do not see, and the search engines are told not to index it. Every change is in the audit log.
- Nothing keeps hidden content visible: the pages are read at every request, the API's answer is never cached, and a picture or a video is asked again each time it is used, so that hiding takes it away at once.
- The pictures and videos of an entry are files of its own folder (`apps/web/content-media/<key>/`), served at `/content-media/<key>/<file>` only to those who may see the entry.

## Measuring the website

- The website's use is measured by a cookieless analytics service (Umami), with events for the steps of the sign-up: the form sent, the email confirmed, the sign-in. No analytics sets cookies. Only the public pages are measured, never the cabinet or the admin area.
- A **cookie notice** has categories (essential, analytics), so that a tool which sets cookies can be added later, after the visitor's consent. It asks once, with analytics off until the visitor allows it, keeps the choice in a cookie of its own for six months (an admin's folded groups of the admin menu are an essential cookie too, `admin_menu`, set only when they fold a group), and a link in the footer brings it back to change the choice. Nothing of the analytics is loaded before the consent. The setting `UMAMI_WEBSITE_ID` names the site and turns the measuring on, with the script of Umami's cloud (`UMAMI_SCRIPT_URL` overrides its address, for a self-hosted Umami); with no id nothing is measured and there is no notice. Admins with `analytics.view` find the link to the statistics, and the list of events, on the analytics page of the admin area.

## The legal pages

- **The terms of use:** what a user may publish through the service, and that a user answers for the terms of the sites their bots gather from. They have a section on the [bots library](./bots-library.md#in-the-rest-of-the-service): what a user allows by publishing a bot (everyone sees it as the library shows it, any user may copy it, and a copy that was made stays), that the author is named unless they choose otherwise, what may not be published, and that an admin may read, block and take the right to publish away.
- **The privacy policy,** and the **cookie notice** above. The policy has a section on the bots library (what is public, what is kept of likes and copies, what the deletion of an account does to them), and says that a bot may have keys of its own and that an admin may let a user's bots work on the service's keys.
- **The refund policy** ([billing](./billing.md#payments)).
- They are written under Ukrainian law by an AI agent and checked by a lawyer before payments start; they name the
  owner as a private person, with an email.
- Each legal page has **versions**. A user accepts the current versions of the terms and the privacy policy at sign-up, and is told when a new one takes effect; the admins see
  who accepted which version, on the user's page of the admin area (`users.view`), and the user has it in their data export. The cookie notice has versions too,
  but it is only told: a user's choice of cookies is made in the notice itself.
- **The cookie notice page** (`/cookies`, linked from the footer) says which cookies the service sets (the session, the language and the visitor's choice), that the analytics sets none and loads only after
  the visitor allows it, what a video of YouTube loads after the press, and how the choice is changed.
- **Versions.** The first version of each page is its content file, whose version is its day. An admin with `legal.manage` publishes the next ones in
  the admin area ([the legal pages](./administration.md#the-pages-of-the-admin-area)): the text in Ukrainian and English and, where the admin writes them, in Russian, French, German and Polish, a short summary of what changed in
  each of those languages (up to 500 characters each), and the time it takes effect (now when none; after the newest version of the page and at most 90 days
  ahead). A version is named by the day it takes effect, with a counter after it when a page has two the same day. The page shows the version in force, whose time has come; a version that waits
  can be cancelled, and one that took effect is kept for good and never changed. Each publication and cancellation is in the audit log.
- **The texts of `2026-12-25`** (the terms and the privacy policy, in Ukrainian, English and Russian) carry the bots library through the policy and the terms. Their version in the contracts moved from `2026-12-22` and `2026-12-23`, so **every user is asked to accept them at the next visit**, as the rule below says: the terms add a permission (to show and copy a bot) and the policy adds public data, and the acceptance is the record of which text a person agreed to. No acceptance is made for anyone by a migration. They are drafts for the owner like the rest, who decides before the cut whether they stand (the version of a text is in its content file and in the contracts, and a test holds the two together).
- **The privacy policy of `2026-12-28`** (I-232, for `0.2.11`) names what sharing a bot keeps, in all six languages: the invitation and the offer to take a bot over (the address an owner types, the access, and that the address is erased when it ends: in 14 days, and up to 90 more for a person held on the waiting list), who sees what of a shared bot (the settings whole, the runs, the posts, who saved the settings last, the names of the channels, and no part of a token or of a saved key for a viewer or an editor), what a guest saved (kept with the bot until its owner's account is erased, with no author once the guest's own is), what a manager gave to a bot (a channel's token, a key of the bot's own or of its data requests: who gave it, its kind, its name and the day, seen by the owner and the managers, kept with the bot when the access ends, and with no account once the giver's is erased), what the owner is told of a manager's acts (the name or the masked address, never a value, 90 days as any notification), the Telegram account number kept with the connecting of a channel (a manager's too), a manager's right to publish, and a bot handed over (all of it goes to the new owner, a private source of the former owner is copied to them, no secret goes and the saved tokens and keys, the notes of who gave them, the invitations that wait and the bot's place in the library are deleted; the guests and the former owner are told who the new owner is; the record of the handover names both accounts by id until either is erased). Only the privacy policy moves, from `2026-12-25` to `2026-12-28`, in the six content files and in `LEGAL_VERSIONS`; **the terms stay at `2026-12-25`** and the cookie notice at `2026-12-23`, so for a user who accepted both only the policy is outstanding: the check is made for each page, and the acceptance records the pages whose version differs from the one the user accepted, so the policy alone (the page that asks keeps its one wording for both, "the terms of use and the privacy policy in force"). No acceptance is made for anyone by a migration, and the acceptances of before stay. A release that goes out on another day moves the version of the policy (the six files and the contracts, which a test holds together).
- **A new version of the terms or the privacy policy** asks every user to accept it at their next visit once it takes effect, on the page that asks
  for the acceptance before the cabinet or the admin area; the acceptances of the earlier versions stay as they were. The admin area shows, for each
  version, how many of the active users accepted it.
- **Telling the users of a version** ([notifications](./notifications.md#for-a-user)). When an admin publishes a version of any page, the terms, the privacy
  policy or the cookie notice, every active user is told once, at once and not at the time it takes effect: the page, the time it takes effect and the summary of the
  changes in the user's language, by the channels the user's settings give (the notification cannot be switched off). A user who does not come back is told by email as well
  as in the bell, and sees the acceptance page at the next visit after the time. A version that is cancelled before it takes effect is told as cancelled to every
  active user, who is told that the texts in force stay as they were and that nothing is to be accepted; if the telling of a version failed (it is logged, and never fails the admin's publication), the cancellation is told all the same. The first version of each page is a content file: it is told to nobody, and it cannot be cancelled. A version cancelled and published again is told again. A
  user who signs up between the announcement and the time it takes effect is not told of it; they are asked to accept it at their first visit after the time, like everyone.
- **Who answers.** The pages name the operator's name and contact email, and the postal address when there is one, which are settings of the
  deployment and never in the repository (`LEGAL_OPERATOR_NAME` and `LEGAL_CONTACT_EMAIL`, both needed; `LEGAL_OPERATOR_ADDRESS`, optional and
  shown only when set). Without the name or the email the pages say that the service is not open yet,
  no new person can sign up (the form, the waiting list and a first sign-in with Google are closed), and no one is asked to accept.
- **Where.** The terms of use and the privacy policy are at `/terms` and `/privacy` in each language, linked from the footer of every page and, in
  its words, from the box that accepts them at the sign-up. The texts are content files (`apps/web/src/content/legal`), their versions are in the
  contracts, and a test holds the two together: a new text is a new version.
- **Acceptance.** The sign-up keeps the versions in force accepted under the email; the first sign-in gives them to the user. A person who signs up with
  Google, and every user when a version changes, is led to a page that asks for the acceptance before the cabinet or the admin area. Who joins the
  waiting list accepts them too. The acceptance of a sign-up that no one signed in to is deleted after 30 days, and the rest goes with the account.
- **Drafts.** Until the owner has read them at the acceptance of the release and a lawyer has checked them (before payments start), each page says that it is a draft.
  The texts cover the test mode: what goes to Google on the service's key, the private chat's id, and that Google's Gemini terms ask users in the
  European Economic Area, Switzerland and the United Kingdom for a key of a paid project, even for their own bot ([record 0013](../development-plan/cross-cutting/decisions/0013-the-test-mode.md)).

## The maintenance mode

- A **maintenance** is either **scheduled**, announced to the users beforehand and cancellable until it starts, or started at once. It may
  name when it is expected to end, or not; the maintenance ends when an admin ends it, not at that time. An announcement is for a start up to
  60 days ahead, and a second maintenance is not started while one is announced or on. An admin with `maintenance.manage` starts, announces,
  ends and cancels it in the admin area, and each is a line of the audit log.
- During a maintenance every page of the website shows the maintenance page, with the status 503 for the search engines and the expected end
  when one is given (in the zone of the visitor's browser), and the service refuses every change of a user. The admin area and the sign-in stay
  open, so that an admin gets in to end it, and so do what reads, the sender's reports of the emails and what a person has read of their own
  notifications. Before its start an announced maintenance changes nothing.
- The bots' scheduled runs go on during a maintenance, unless an admin pauses them.
- The users are told when a maintenance is announced, starts, ends or is cancelled ([notifications](./notifications.md#for-a-user)), each with
  when it starts and when it is expected to end. A maintenance that started at once is told as started; the start of an announced one is
  told within a minute of its time. One that is ended before the users were told it started is told to them as cancelled.
