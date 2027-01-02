[← Development plan index](../README.md)

# Flows of news-bot

A flow is an ordered chain of steps that delivers one or more releases; an orchestrator runs it with the procedure `run-flow` and keeps its log. One file
per flow, `flow-<n>-<slug>.md` from the flow template of the plan method, and its log `flow-<n>-<slug>.log.md` from the flow-log template. Numbers are
identities; the order between flows is the `Needs:` line of a flow, else the number. A finished flow stays here.

The table is written from the flow files by `harness plan summary`; edit a flow file, not this table.

<!-- flows-index:start -->
| Flow | Releases | Mode | Size | Est. usage | Status |
| ---- | -------- | ---- | ---- | ---------- | ------ |
| [1 — First version](./flow-1-first-version.md) | `0.1.0-dev.1`, `0.1.0-dev.2`, `0.1.0-dev.3`, `0.1.0-dev.4`, `0.1.0-dev.5`, `0.1.0-dev.6`, `0.1.0-dev.7`, `0.1.0-dev.8`, `0.1.0-dev.9`, `0.1.0-dev.10`, `0.1.0-dev.11`, `0.1.0-dev.12`, `0.1.0-dev.13`, `0.1.0-dev.14`, `0.1.0` | seamless | 259 SP | 71.1% (some steps not estimated) | ✅ |
| [2 — The service for many users](./flow-2-service-for-many-users.md) | `0.2.0-dev.1`, `0.2.0-dev.2`, `0.2.0-dev.3`, `0.2.0-dev.4`, `0.2.0-dev.5`, `0.2.0-dev.6`, `0.2.0-dev.7`, `0.2.0` | seamless | 288 SP | 79.1% | ✅ |
| [3 — Payments and support](./flow-3-payments-and-support.md) | `0.3.0`, `0.3.1`, `0.3.2`, `0.3.3` | seamless | 101 SP | 27.1% | 🟡 |
| [4 — Telegram channels as sources, the referral program and the development environment](./flow-4-telegram-referrals-environments.md) | `0.4.0`, `0.4.1`, `0.4.2` | seamless | 54 SP | 18.8% | ⬜ |
| [5 — Fixes of the first version](./flow-5-fixes-of-the-first-version.md) | `0.1.1` | seamless | 14 SP | 4% | ✅ |
| [6 — The service opened to everyone](./flow-6-service-opened-to-everyone.md) | `0.2.1`, `0.2.2`, `0.2.3`, `0.2.4`, `0.2.5`, `0.2.6`, `0.2.7`, `0.2.8`, `0.2.9`, `0.2.10`, `0.2.11`, `0.2.12`, `0.2.13`, `0.2.14`, `0.2.15`, `0.2.16`, `0.2.17` | seamless | 674 SP | 166.1% | ✅ |
<!-- flows-index:end -->
