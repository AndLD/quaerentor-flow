[← Design records](./README.md)

# 0010 — Support and incidents: conversations with the users and incidents by fixed rules, built in the service, with Sentry for the errors of the code

**Status:** accepted · **Date:** 2026-12-31 · **Deciders:** the owner (answered each question on 2026-12-31); written by the orchestrator of flow 6

## Context

`0.3.1` gives the users a way to write to the service and shows the admins what fails before anybody writes ([support](../../../product/support.md)). The payment gateway asks for a support that answers, too ([record 0009](./0009-the-payment-gateway.md)). The parts that are there: the notifications in the app and by email, the alarm chat with its severities, the files, the queues and the permissions `support.view` and `support.manage`, with no page behind them.

## Options

1. **A help desk from outside:** ready at once, but one more place with the users' data, and it knows nothing of a bot or a run.
2. **All in the service, the errors of the code too:** the traces, their grouping and the source maps would be built again.
3. **The conversations and the incidents in the service, the errors of the code in Sentry.**

## Decision

**Option 3.** The rules are in the [specification](../../../product/support.md); what the design holds:

- **A new module, `support`,** owns the reports and the incidents. It takes what happened from the other modules by their events and by the queue, and no module waits for it: a failure to record an incident fails nothing else.
- **A report is a conversation:** messages of the user and of the admins, each with up to three pictures behind the `FileStorage` port, and the context that the user saw before they sent it.
- **An incident is one row for one failure,** found by a fingerprint (the source, the kind and the place, never an id of a request or a text of a user), with a counter, the first and the last time, and the users and bots it hit. The severity is given by rules and is raised when more users are hit; an admin may change it. No model has a part in it.
- **What the user's own setup causes is no incident** (a wrong key, a used-up quota, a channel that refuses the bot): it stays the user's notice.
- **The alarm chat** gets each severity of an incident and each new report as kinds of its own list ([I-245](../../issues/archived/I-245.md)), so an admin switches them there. An event that has a kind of its own already is told once, by that kind.
- **Sentry** stands behind the `ErrorReporter` port, on its free plan, in its EU region: an error with the correlation id and with nothing of a person. An incident links to it; without Sentry's settings the port reports nowhere and all else works.

## Consequences

- **Easier:** an answer is given beside the bot and the run it is about; one deletion and one export of an account hold its reports too.
- **Harder:** the service carries the conversations, their pictures and the clean-up itself; an email to the address of support is outside the page, by choice.
- **Left out, by the owner:** a summary of an incident by a model, which is [put off](../../../product/backlog.md).
- **Done by:** [phase 18](../../phases/phase-18-support-and-incidents/README.md).

## Cited by

[Phase 18](../../phases/phase-18-support-and-incidents/README.md), [support](../../../product/support.md).
