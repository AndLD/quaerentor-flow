[← Development plan](../../README.md)

# Phase 4 — Post and Telegram publishing (22 SP)

**Status:** ✅ Done · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

Every search run that takes news items makes one post: a digest by topic within the news limit, written by the template in checked Ukrainian, and published to every Telegram channel with each message id kept ([publishing: the post](../../../product/publishing.md#the-post), [publishing: topics](../../../product/publishing.md#topics), [publishing: writing the post](../../../product/publishing.md#writing-the-post), [publishing: channels and networks](../../../product/publishing.md#destinations-and-networks)).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [4.1](./4.1.md) | Compose a post: the topics in their order, the news limit by importance, the other items skipped | C2 | 2 | ✅ |
| [4.2](./4.2.md) | Render a post by the template in Telegram's HTML, with its media | C2 | 3 | ✅ |
| [4.3](./4.3.md) | Check the post's Ukrainian language and spelling, correct it once, and reject it with a reason | C3 | 3 | ✅ |
| [4.3a](./4.3a.md) | Load the language rules of the post check from an owner-edited file, validated at start like the template | C2 | 2 | ✅ |
| [4.4](./4.4.md) | Split a long digest between news items under Telegram's message limit | C1 | 2 | ✅ |
| [4.5](./4.5.md) | Publish a post to every Telegram channel, media first, keeping every message id | C2 | 5 | ✅ |
| [4.6](./4.6.md) | Compose and publish the post after each search run, with the end-to-end spec of a scheduled digest | C2 | 5 | ✅ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** The end-to-end spec of the scheduled digest passes: at a scheduled time the stub Telegram receives the media and the digest in every channel, in topic order and within the news limit; a run with no item publishes nothing; a post that fails the language check twice is stored as rejected and not sent.

## Implementation log

Printed from the merged pull requests: the plan-log command of the profile (every squash commit carries a `Plan: <task id>` line). Each task writes
its own log, `<id>.log.md`, beside its task file.
