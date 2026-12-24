[← Product specification](./README.md)

# Users' data requests

A user fills a **fixed item** of a bot with a request of their own to an outside API: a **data request**. How a fixed item shows in a post is in
[publishing](./publishing.md#fixed-items); this file is how a user defines its request and how the service guards it.

## Defining a request

- A fixed item belongs to its bot, and the number of fixed items a bot may have comes from the [plan](./plans-and-limits.md#the-plans); an admin
  may raise it for one user.
- The bot's fixed items are edited in the cabinet with a form for the request (the **editor of the requests**): the method (`GET` or `POST`), the address, the query, the headers and the
  body, with the variable of the post's date; and for each field of the item, where its value is taken from in the answer (a JSON path, or a
  selector of a page), its type, its checks and its format.
- A header may hold one of the user's keys. It is kept encrypted, as a bot's token is, and shown only by a masked hint.
- The form has a **test**, which sends the request now and shows the values it read. The tests are counted against a small daily limit of the
  user. A saved key cannot be read back, so a test of a header that holds one asks for the key again.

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
