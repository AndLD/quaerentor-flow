[← Product specification](./README.md)

# Users' data requests

A user fills a **fixed item** of a bot with a request of their own to an outside API: a **data request**. How a fixed item shows in a post is in
[publishing](./publishing.md#fixed-items); this file is how a user defines its request and how the service guards it.

## Defining a request

- A fixed item belongs to its bot, and the number of fixed items a bot may have comes from the [plan](./plans-and-limits.md#the-plans); an admin
  may raise it for one user.
- The bot's fixed items are edited in the cabinet with a form for the request (the **editor of the requests**): the method (`GET` or `POST`), the address, the query, the headers and the
  body, with the variables of the post's date and of the bot's secrets; and for each field of the item, where its value is taken from in the answer (a JSON path, or a
  selector of a page), its type, its checks and its format.
- The form has a **test**, which sends the request now and shows the values it read. The tests are counted against a small daily limit of the
  user. A saved secret cannot be read back, so a test of a request that uses one asks for its value again.

## The secrets of a bot

A key of an outside API is a **secret of the bot**: a name with a value, kept apart from the bot's settings.

- The secrets are listed on the page of the bot's fixed items, each with where it is used. A value is kept encrypted, as a bot's token is, shown only by a masked
  hint, never read back (a value is at least 8 characters), and can be replaced or taken away. Only the data requests use the secrets, and a bot keeps at most 20.
- A request uses a secret by a variable, **`{secret:NAME}`**, in the form of the date's `{date:yyyyMMdd}`: it stands in any part of the request that the
  user edits, the address, the query, a header or the body (not in the address's host, which the logs and the admin area name, nor in the item's link, which a post shows). The
  editor tells at once a name that has no value and takes the value there.
- The **settings hold the names and never the values**, so a snapshot of the settings, the copy of a bot in the cabinet, the copy of a public bot and a public page show the
  names and no value. A copy has the names and asks its user for the values; the export of the user's data lists the names and their hints.
- At a run, the runner alone opens the values and puts each in by the rules of its place (escaped in an address and in a query, as they are in a header and in a
  body); the guards below look at the address after the values are in. A request whose secret has no value is **not sent**, its item is left out of the post, and the run says which
  name is missing.
- A value never comes out: not in an answer of the API, a log, an error, a record of a run, the result of a test, the admin area or a post, also when the outside
  service sends it back in its answer (a test hides it, a run leaves the item out). After a redirect to another origin neither the headers nor the body are sent.
- **A key is sent only to the addresses it was given for** (task 22.2). The owner gives a value for the **origins** of the requests that use the name (the scheme, the host and the port; the path and the query do not matter, a subdomain, another port and another scheme are other origins), and the origins are kept with the value, **inside what is encrypted**, so that they cannot change apart from it. At a run the runner sends the key to a request only when the origin of its address is one of them, whatever version of the settings the run has; one that names another leaves its item out of the post, with the name of the secret and the request in the reason, and nothing is sent. After a redirect to another origin nothing of the request goes on, as above. A save that moves a request to an origin the key was not given for is not refused, since the address is the settings' to change; the page, and the list of the secrets, say that the key does not hold there and has to be given again, **which only the owner can do**: an editor of the bot (a guest, [sharing a bot](./bots.md#sharing-a-bot)) sees that the owner has to, a name and its origins and no part of the value, and never a value. The same holds when a variable is put into another request or a header is renamed: the origin decides, and an origin that the owner never gave the key for gets nothing. A secret with no origin, such as a name given before any request used it, is sent nowhere until it is given again.
- A key that was saved before this rule is bound, once, to the origins of the requests that use it in the newest settings of its bot, by the runner when it starts; it asks nothing of the owner, and a second run finds nothing to bind.
- A name that a request still uses cannot be taken away; the answer names the requests that use it. Rotating the keys of the secrets moves the values too, and erasing a bot erases them.
- A request that an older version stored with **secret headers** is read as a header whose value is a variable named for the header (`X-Api-Key` becomes `{secret:X_API_KEY}`); the user gives it its value again.

## The guards

Every data request, in a test and in a run:

- goes to an **HTTPS** address only;
- is checked after its name is resolved and after each redirect: no private, loopback or metadata address;
- waits at most **10 seconds**, and reads an answer of at most **1 MB**;
- is sent **once per item and run**;
- is refused when its domain is on the **block list** that the admins keep for the whole service.

A request that a guard stops, or whose answer fails a check, leaves its item out of the post, and the post still goes out
([publishing](./publishing.md#fixed-items)). A request blocked by the guards is told to the admins, in the bell and by email, with the reason in words in the language of each admin. The
notice names the domain (its registrable domain, so that every subdomain of one domain is one notice) and is sent once a day for a domain and a
reason, at most 10 notices a day; what the cap holds back is told in one notice at the start of the next day, as the number of domains.

## What the admins see

The admin area lists the outside domains the users' requests call in the last 30 days with their failures and the refusals of the guards (the domain
of each call alone is kept: never the address, its query or the answer), keeps the block list of domains, and sets a user's limits of data
requests ([administration](./administration.md#the-pages-of-the-admin-area)). The feeds the service reads for the library are not counted.
