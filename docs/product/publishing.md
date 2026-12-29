[← Product specification](./README.md)

# Publishing

How the items of a bot's search run become one post on the social networks, and how the post leaves them. Everything here holds for each
[bot](./bots.md) on its own: the topics, the template, the destinations and the retention period are the bot's, set by its user in the
[cabinet](./accounts.md#the-cabinet).

## The post

- A post is not one item: it is a **digest**. Each [search run](./search.md#the-search-run) that takes items makes **one post**,
  which lists them grouped by **topic**, and that post is published once to every [destination](#destinations-and-networks). A run that takes no items
  item makes no post.
- Every post is kept in the service's own store with its own **post id**, with the items it lists, whatever happens to it on the networks.

## Topics

- The **topics** are the bot's, set by its user. They are the same groups as the
  [topics to include](./search.md#topics-to-include) of the search criteria. The owner's bot's topics, in order, with the icons and
  the names a post shows:
  1. 💰 Економіка, фінанси, ІТ та світ
  2. 🛡 ЗСУ, озброєння та допомога (the national army, its weapons and the international aid)
  3. 🪖 Мобілізація та військовий облік
  4. ⚖️ Держпослуги та закони
  5. 🚆 Інфраструктура та транспорт (nationwide)
  6. ⚡ Енергетика та побут
  7. 🎭 Культура, спорт
  8. 📍 Локальні, with the note «великі міста, лише масштабні зміни» (Kyiv, Kharkiv, Dnipro, Lviv, Odesa, Kryvyi Rih and the other large
     cities, large changes only), in two parts: Міста та влада; Системні зміни
- The **icon of a topic**, the **emoji of an item** in the template and the **emoji of a fixed item** are fields that take any short text, and each has a button
  that opens a **picker of emoji**: a search in the language of the page (uk, en, ru), the groups, the five skin tones, the emoji used last in this browser
  and "Clear the field". A press puts the emoji in the field and closes the picker; the preview of the post shows it at once. A value that is no emoji
  stays as it is, and what the API takes does not change. The list of emoji is a file of the website's own address, loaded when the picker opens.
- Each item belongs to exactly one topic. In the post, the topics follow the order of the list, and a topic with no item in this
  run is left out.
- One post lists at most the **item limit**, configurable from 1 to 300 and 30 by default. When a run takes more items than that, the most important
  ones are listed, and the others are not and stay in the store as skipped.
- A topic may have a **limit of its own**, the most items of that topic one post lists: a whole number from 1 to 300, **empty by default**, and
  then nothing changes. It is set in the settings of the bot, on the page of the post beside the topic's icon and note, and the page of the bot in the
  admin area, a draft and the comparison of a draft show it. **The topic's limit counts first, then the post's**: from a topic with more items
  than its limit the most important ones are listed (on a tie, the earlier item of the run), the others are treated as those beyond the limit of the post
  (they stay in the store as skipped), and only then the limit of the post is applied to what is left, so the places that a topic leaves go to the
  other topics. A [fixed item](#fixed-items) does not count against the topic's limit, as it does not against the post's, and the limit of a topic
  shown in parts is the limit of the whole topic, not of each part. A limit that is more than the post's own has no effect.
- The topic's limit is stored with the topic **only when it is set**: a topic with none has no such field in the stored settings, so a version of
  the service that does not know the field goes on reading every bot that has none (the field is not part of the
  [public view](./bots-library.md#what-the-public-sees-of-a-bot-and-what-never) of a bot either).

### Fixed items

- A topic may have **fixed items**: a line that belongs to the topic and is filled only by its own kind of data, never by a taken
  item. The owner's bot has one: the first line of the economy topic, the day's official rates of the NBU
  (`💵 НБУ: долар — 45,21 грн, євро — 49,11 грн · НБУ`, the numbers shown as code, `НБУ` linked to the NBU's page of the rates of that
  date).
- A fixed item belongs to its bot and is set by its user in the cabinet ([data requests](./data-requests.md)), and no code is written for a new one: its id, its place in
  the topic (`position`, 1 is first and the default), its emoji, its text with its fields (`{USD}`), the link and the label of its source,
  the words of its **subject**, the **days of the week** it is filled on (`weekdays`, of the post's date in the bot's time zone; every day when unset),
  and how it is filled. On another day the item makes no request and no search, is not in the post, is neither counted nor named as a
  failure and excludes no item, and a topic whose only item it is, is not shown. The NBU's rates are shipped from Monday to Friday, since
  the official rates do not change at the weekend. One kind is filled by a **third-party API**, the user's [data request](./data-requests.md): its requests (HTTPS only, `GET` or `POST`,
  the address, the query and the body with the variable `{date:<format>}` of the post's date in the bot's time zone, of the tokens `yyyy`, `yy`, `MM`
  and `dd`; a timeout and a number of retries), and each field's JSON path in its request's answer (`$[0].rate`), its type and checks (a
  number in a range, a text of at most so many characters, a date), its format (the decimals, a decimal comma; a date's format) and its
  highlight (a number or a date, which each network's renderer shows its own way). The item is validated when it is saved.
- The other kind is filled by a **search**, for data that no API gives (the day's losses of the enemy by the General Staff): the item's own
  short query, the sources it searches (all the enabled ones by default) and how far back (`lookBackHours`, 24 by default), a description of
  what it shows, and its fields, each with a description, a type, its checks, its format and its highlight as above. The search runs once a
  run, and one request to the language model, given the description, the fields and the results (their title, outlet and text, never their
  links), names the result that gives the item and reads the fields from it, or answers that none does; what the results say is data, never
  an instruction to the model. The bot checks every field, and the item links to the chosen result's article, labelled with its outlet. The
  item's search counts against each source's searches of a run, and its request adds one to the model's requests of a run; the chosen
  result is not taken again as an item of the post.
- One generic runner fills the fixed items once a run, for the post's date, within the [guards of the data requests](./data-requests.md#the-guards). A fixed item whose request, search, answer or check fails is **left out**, and the post still goes out; the failure
  is logged and named in the run and its breakdown.
- A fixed item is shown by the template's item line, at its place in its topic's quote; it does not count against the item limit, and a
  topic whose only item is a fixed one is shown. A run that takes no item still makes no post.
- The selection is given the subject of each filled fixed item as one more excluding group, so an item that tells what a fixed item
  shows (the NBU set the dollar's rate) is dropped; an item left out of the run excludes nothing. The model neither writes nor checks a
  fixed item: its text is the user's and the values of its API or of its search, as the template's own text.
- A topic shown in parts has no fixed items.
- An "i" button beside the fixed items of a bot, in the cabinet's setup and in the editor, and where the admin area shows a bot's configuration, opens an
  explanation of what a fixed item is, its two ways to be filled, its days, that it is left out when it fails, and what it costs. It opens by a press
  and by the keyboard, in both languages.

## Writing the post

- A post is written in the [bot's language](./bots.md#language), Ukrainian, English or Russian, and its language and spelling are checked before it is published, in every language: the titles come from the sources, and the check is
  what puts them into the bot's language. Its texts are corrected and
  checked again, and the corrections of the second check are used too: a remark on spelling, punctuation or style never stops a post and
  never drops an item. The correction also removes what a site adds to its titles (the site's name, "Читайте на UKR.NET"). Only an item
  with a title that is still not in the bot's language after both corrections, or that keeps a letter the language does not use, is left out and stored as
  skipped, and the rest is published; a summary like that is left out alone. A post is rejected, and stays in the store with the
  reason, only when no item of it is left, or when the check could not be made. What was corrected and what remained is logged.
- The post is written by the **template** of each destination: a description its user edits that sets the post's header, how a topic
  and each item in it are shown, the text formatting (bold, italics, underline, a spoiler, links), the footer, and the media of the post
  (a photo or a video). The template, like the language rules, is changed without a change of the product.
  While its user edits it, the cabinet shows the post it would make of sample items, written as a real post is; nothing is sent, no model is
  asked, and it is not a run.
- The owner's bot's post follows the owner's draft ([the archive](./archived/README.md#the-draft-of-a-post)), with **no empty line** between
  two topics, between two items or before a part of a topic; one sets the header, the summary and the footer apart from the topics:
  - a **header** in bold with the date in capitals (`🇺🇦 ГОЛОВНЕ ЗА 6 ГРУДНЯ`), and under it in italics the weekday and **the span of the
    news**: both ends of the search run's time window in the bot's time zone (`Середа · з 19:00 8 грудня до 00:46 9 грудня, новини, що стосуються кожного`), their dates left
    out when both fall on the day of the post (`Середа · з 07:00 до 10:00, новини, що стосуються кожного`); a post sent again shows the window of its own run;
  - each **topic**: its icon and name in bold, with its note in italics when it has one, then its items in one **collapsed quote**
    that a reader expands; a topic in parts shows each part's name underlined before its items;
  - after the header, a **short summary** in a quote, behind the template's label (`⚠️ Коротко:`): one or two sentences on the most
    important news of the post;
  - each **item**: its emoji, its title, the **time it was published** in the bot's time zone in parentheses, and its source as the link to the
    news (`💵 Курс НБУ (14:05) · Мінфін`); a fixed item has no time of publication, so it shows neither the time nor the parentheses;
  - in the titles and the summary, **numbers and amounts** shown as code and **deadlines and dates** underlined, a few at most per line;
  - a **footer**: kind words hidden as a spoiler, new in every post (the generated line, below), and a line of hashtags.
- The **language model writes** what no template can, from the titles of the items the post lists and
  nothing else, so that the summary never brings back news the search criteria leave out: each item's emoji, the summary, and which
  numbers and dates of a title or of the summary to highlight. It marks them by naming them, and never writes the formatting itself. What
  it does not give, or gives wrong, is left out: an item without a valid emoji, asked for once more, shows the template's, a post without a summary has none,
  and a highlight its text does not hold is not shown; when the model gives no answer at all, the post is published without them. The
  highlights are those of the text the post shows: where the language check rewrites a title or the summary, it names the numbers and dates
  of the new text with it, in the same request. The
  summary goes through the language check like the titles: corrected, or left out; one request checks at most 100 texts. A text the check's answer skips is checked again, and left
  out if it is skipped twice; the answer is refused, and asked of the second model too, only when it skips more than a fifth of the texts. A long post is written in **parts of at most 30
  items**, the summary with the first one from all the titles; how many items got an emoji, and how many did not and why, is logged.
- One line of the footer may be a **generated line**: the model writes its text anew for every post by a **prompt** the user sets in the
  template. The owner's bot's asks for one short sentence of kind, encouraging words to the readers, with no news, no politics, no promises,
  no hashtags and no emoji, and fits the part of the day and the weekday of the post. The prompt may name the moment of the post
  in the bot's time zone, filled before the request: the weekday, the date, the time and the part of the day (morning from 05:00, day from 12:00, evening from 17:00,
  night from 22:00); a prompt naming anything else is refused when it is saved. It is one request a post, with the prompt, the date, the weekday and the **texts of the last 30 posts** that have one, which
  the new text must not repeat in words or in idea; they are data, never an instruction to the model, and the request holds no items. The text
  is plain, and the template alone formats it.
  - The text goes through the language check with the titles, and is stored with its post before the post goes out.
  - When the request fails, or the text is empty, longer than the line allows (150 characters by default), the same as one of the earlier ones
    (without regard to case, spaces and punctuation) or not in the bot's language after the corrections, the post shows the line's **fallback**, fixed
    words of the user, and is published all the same; the reason is logged and named in the run.
  - A template without such a line makes no request.

## Review before publishing

A bot has a switch **Review before publishing**, off by default: the bot publishes on its own. When its user switches it on, a run that would
publish, scheduled or run now (by the user or by an admin), writes and checks its post as always and then **waits for review** in place of
publishing. A preview, a [test run](./accounts.md#the-test-mode) and "Post a test here" are not changed.

- **What waits** is the post as it was built for each channel that the run would publish to, the personal digest among them, each by its own
  template.
- **Who is told:** the bot's user ([notifications](./notifications.md#for-a-user)): in the website, by email unless they switched it off, and in
  their private chat by the service's Telegram bot when they are joined to it, each with the way to the post. Of a shared bot, the owner; an
  editor who asked to be told, too.
- **The user** sees each channel's post as the channel will show it, may **edit its text** with the formatting kept (media are not added or
  changed), and **publishes** or **discards** it. The language check is not made again over what the user wrote; the service holds only what the
  network takes, and splits a long text into messages as it splits any post.
- **Publishing** sends the post once, to the channels it was built for that are live at that moment; with none of them live it is refused, with
  the reason. A channel added or switched on after the run gets nothing.
- **How long it waits** is a choice of the bot, beside its switch: from **1 hour to 7 days**, **24 hours** by default, counted from when the post
  was written. At the end of the wait the bot's choice of **what happens then** applies, as below.
- **No expiry at all** is another choice: the post waits until its user publishes or discards it. The bot's page lists its waiting posts with
  their age, and the user is reminded **once**, by their channels as the first notice goes, after the bot's waiting time would have ended (the
  hours the bot has set count for the reminder). With no expiry there is no end to publish or drop at, so the choices below refuse it.
- **What happens at the end of the wait** is one of two: the post is **dropped** (the default), kept in the store as expired and sent to no channel,
  or it is **published by itself**, to the channels it was built for that are live at that moment, with the text as it stands, edited or not. A post
  published so is like any other published post (counted, kept and taken down as one), and its run records that it was published at the end of its
  wait, not by a person. When no channel it was built for is live at that moment, it is dropped.
- **What happens to the items of a dropped post** is another choice: they **stay taken** (the default), so that a later run does not take them
  again, or they are **freed**: the window of the dropped post is no longer covered, and a later run may take the items again if they still fall in
  its time window. A post that its user discards is dropped too, so the choice applies to it as to one that expired. A freed item is never published
  twice, since the post that listed it was never published, and a decision is made once. The items of a published post are never freed.
- **The choices that do not fit together are refused with the reason:** no expiry with publishing at the end, no expiry with freeing the items, and
  freeing the items with publishing at the end.
- **A post keeps the rules it was written under.** A change of the bot's settings changes only the posts written after it; a post that waits goes
  on by the rules it was written under, and the post's page says them (how long, what happens at the end, the items), with when it was
  reminded of, where it was.
- **A person and the end of the wait never meet:** the post is decided once. A press of Publish or Discard is refused once the post's time is
  up, and the end of the wait finds a post that a person decided meanwhile decided already.
- **A later run does not wait for it.** The bot runs as usual and takes only new items; its post waits beside the first, each for its own time.
  A waiting run has ended: it holds no other run back, the next time window starts from it, and it counts once in the plan's runs.
- **Its items stay taken** unless the bot's choice frees those of a dropped post, as above.
- **What is recorded:** the run keeps whether the post was published after a review, **whether it was edited** before that, by whom and when, or
  that it was published at the end of its wait, or discarded and by whom, or expired, and whether its items were freed. The post keeps the text as it was published.
- A published post is like any other: its [retention period](#deletion-after-the-retention-period) counts from when it went out, it is taken
  down and counted in the statistics as any post, and a channel that did not get it whole gets the rest as
  [above](#a-post-that-reached-a-destination-only-in-part). A resend of it sends the text that the user approved, and **never writes it again**.
  A post that waits, was discarded or expired is in no channel and is not counted as published.
- Switching the review off publishes nothing: what waits is still published, discarded or left to expire.
- An admin sees that a post waits, the rules it waits under and what became of it, and cannot edit or publish it. The bot's choices are among the
  settings the admin's view of a bot shows.

## Destinations and networks

- A **channel** is a group or a channel on a social network. A **destination** of a bot is one channel with its own template; a post is
  published to every destination of its bot. Where this file says a channel, it means the channel of a destination.
- On Telegram a channel can also be one topic of a forum group: every message of the post goes into that topic. Two topics of one group are two
  channels.
- The **personal digest** is a destination of its own kind: the user's private chat with the service's Telegram bot, instead of a channel
  and with no Telegram bot of the user's own ([accounts](./accounts.md#the-test-mode)). It has a template as a channel has, one a bot, may
  stand beside channels, may go to the bot's [readers](./readers.md) too, and every post of it starts with the name of its bot, since several bots of a user write to one chat. The service's
  bot sends it, about 30 messages a second at most and one a second to a chat, so the digests of one hour wait for each other; a limit of
  Telegram delays a digest and never fails it. Telegram lets a bot delete a message of a private chat for **48 hours** only: the retention
  period does not apply to a digest, and it can be taken down for 48 hours after it was sent, which its page says. After `/stop` or a block
  of the service's bot nothing is sent, and a bot with no other destination is paused until its user joins again. While Telegram does
  not take the service's bot the digests wait, and their users are told; a channel with a bot of the user's own is not affected.
- Each destination has a **mode**, which its user sets on the bot's channels page, the digest too:
  - `live` (a destination stored with no mode is live) gets the posts of the scheduled runs and of "Run now"; each live destination costs
    requests of the user's key, since its post is written apart.
  - `test` gets a post only when the user presses "Post a test here". That is a run of its own kind (the trigger `channel_test`) on the
    user's own key, counted among the plan's runs as a preview is, whose post is written and sent to that destination alone. It takes no
    item, so the next scheduled run still publishes the same news in the live destinations, and it covers no time window. The test post of the
    **digest** goes to the bot's [readers](./readers.md#the-posts) too, each chat with a delivery of its own, and to no reader in any other case.
  - `off` gets nothing, and keeps its token, its template and its posts; one press brings it back. The retention and the take-down still
    work in a destination that is off.
  - The destinations share the topics, the sources and the schedule and differ in the template. A change holds from the next run: a run under
    way goes by the settings it started with, a destination that is switched on gets no old post (a post written again for a resend skips it),
    and neither the first send, the rest of a post nor a resend goes to a destination that is **off now**.
  - A bot with destinations and **none live** starts no scheduled run and refuses "Run now" (`no_live_channel`), since it would spend the key and take
    items for nobody; its page says so, and it shows no next run (a bot with no destination at all is another matter: it has not been given one yet). The last live destination is switched off after a question. A run's page
    names the channels it went without because they were a test or off.
- The service publishes to **Telegram** only. Instagram, Facebook, Threads and X follow in later versions, each on its own (see the
  [versions](./README.md#versions-of-the-product)).
- A post with media is published as two messages in a row: the media (a photo or a video) first, then the text of the digest. A post without
  media is the text message alone.
- A text too long for one message on a network, by its characters or by its formatting (Telegram takes at most 4096 characters and 100
  formatted pieces, each bold, underline, code, quote or link, in a message, so a digest of about 30 items with their links and highlights
  passes it; and it refuses a message whose formatting data, mostly the addresses of its links, passes about 10,000 bytes, so a digest of 30
  Google News links, each about 470 characters long, passes that too), is published there as several messages in a row, split between news
  items, never inside one; a topic's collapsed quote is then closed at the end of a message and opened again in the next.
- Each post keeps, for each channel, the ids the network gave its messages there, so that the post can be found and deleted, every message of
  it, on every network later.
- A message whose send fails at the network level (the connection refused or dropped) is sent again, up to **3 tries**, 1 and then 3 seconds
  apart, as one that Telegram limits by rate is; the log keeps the code of the network error. A message that gets no answer in **30 seconds**
  is not sent again, since it may have gone out.
- **The messages of a post are paced** to what Telegram allows: about one a second to a chat, and no more than twenty a minute to a group or
  a channel. A message that Telegram still refuses with a wait (`429`, `retry_after`) is sent again after it, up to 3 tries and a wait of at
  most a minute; past that it is tried again later, or reported as the delivery's reason, as any other failure that passes.

### A post that reached a destination only in part

- When a channel stops taking the messages of a post after some went out, the post is published and stored with that channel's messages
  so far and the reason, and with the post as it was written, so that the rest is the same text. The service sends the **rest** itself, to that
  channel only, from its first unsent message on and in order, about **2** and **5 minutes** later, inside the run's work. It does not when
  the channel's last message got no answer in time: that message may be there, which only a person can see. In the service the run stays in
  publishing until then, so no resend works beside it, and a resend never sends that message again: it sends what comes after it.
- When the rest still does not go out, the bot's user is told, for each such channel, how many of how many messages it got and why, and
  a resend ([administration](./administration.md#what-the-admins-do-with-runs-and-posts)) sends the rest from the first unsent message,
  without writing or checking the post again. A post every channel has whole keeps only its message ids.

### A post that reached no destination

- A post that no channel accepted stays stored as composed (one that was [reviewed](#review-before-publishing) is sent again as approved, not written again). Its items are already listed or skipped, so a later run neither takes them
  again (their links are stored) nor publishes them. Of the texts the model wrote for the post, only the one of the
  [generated line](#writing-the-post) is stored.
- Its user or an admin can send it again ([administration](./administration.md#what-the-admins-do-with-runs-and-posts)): its listed news
  items are grouped by topic as a run groups them and its skipped items stay skipped, the fixed items of the topics are filled again for the
  time of the resend, the model writes the emoji, the highlights and the summary again, and the language check runs again. The generated line shows the text stored
  with the post, or its fallback when the post has none, and the model is not asked for a new one. It is published to
  every channel and stored as published with its message ids, or stored as rejected when the check leaves nothing of it; when it again reaches no channel, it
  stays composed and can be sent again.
- The post is written by the bot's settings of the moment of the resend: its template, topics, fixed items and destinations, so a correction
  of them applies; the news and which of them are listed stay those of the run. A post that cannot be written again (no key of the model, a
  model that stays unavailable) stays composed, with the reason on its destinations, and nothing is sent. A post that a channel may have,
  whole or in part, is never written again.

### What a resend, a take-down and a clearing say

A resend, a take-down and a [clearing of a run](./administration.md#clearing-a-run) are done by the runner after the page has asked for them, so the page says only that
they are asked for. When the runner has done one, it tells **the person who asked**, in the bell, in their language, what came of it
([notifications](./notifications.md#for-a-user)), for a user's own bots and for an admin who acts on another's alike:

- **A resend:** how many messages it sent, and the channels that still miss how many messages, with the reason of the first; or why it did nothing: the post is
  whole in every channel, the run is in no state that sends again (it works or waits), the language check left nothing of the post written again, or the
  post could not be written again, with its reason.
- **A take-down:** how many messages came down; or, when a channel kept some (a destination with no token, a message that Telegram will not delete, a private
  chat past its 48 hours), how many came down and which channels kept how many, with the reason. One channel that keeps its messages does not stop the others
  from coming down, and a take-down asked again does the rest. A post with nothing left in any channel says that there is nothing to take down.
- **A clearing:** how many messages came down and that the run and all it left are gone, with what the store still holds if it does; or why nothing was deleted: a run of
  the bot works, a message could not be deleted (the run stays), or the run is gone already.
- A failure that may pass is tried again and told once, at its end. A job that failed on every try says so, and waits among the failed jobs of its queue
  ([administration](./administration.md#the-pages-of-the-admin-area)); when an admin retries it from there, its own answer comes when it ends.

## Deletion after the retention period

- Deletion after the **retention period** is a setting of each bot, which its user turns on or off; the period is the bot's, at most what its
  [plan](./plans-and-limits.md#the-plans) allows, so every published post older than it is deleted from every network.
- The period **in force** is the one that counts, whenever a post was sent: the bot's newest setting, cut to what its user's plan allows
  now. Turning deletion on, a shorter period or a smaller plan reaches the posts already sent, and those already past the period go at the
  next pass. A longer period, or turning deletion off, keeps the posts that are still in the channels; a deleted post does not come back.
- Deleting a post from the networks never deletes it from the store; the post is marked as deleted there, with the time.
- **The written post of a preview, of a test run and of a channel test:** a preview and a test run reach no channel, so the bot's retention period
  does not apply to them; their own period is **7 days** from the run, whether the bot deletes its posts or not, and the same hourly pass applies
  it. A channel test sends its post to one test channel, so the bot's period still takes its message from the channel, but the written post that
  the test leaves in the store is emptied by the same 7 days. The pass empties the text and the picture of the post and the news the run took
  (its candidates and its fixed items), and marks the post as deleted with the time; the run itself and its counts stay, since the limits count
  it. The run's page shows such a post as taken down, with no text, whether its channel message was taken down earlier (then the time of that) or not.
- Its user or an admin can also take a single post down by hand ([administration](./administration.md#what-the-admins-do-with-runs-and-posts)).
