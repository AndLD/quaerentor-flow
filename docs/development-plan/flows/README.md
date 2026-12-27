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
| [3 — Payments, support and the development environment](./flow-3-payments-support-environments.md) | `0.3.0-dev.1`, `0.3.0-dev.2`, `0.3.0-dev.3`, `0.3.0` | seamless | 87 SP | 23.7% | ⬜ |
| [4 — Referral program](./flow-4-referral-program.md) | `0.4.0` | seamless | 15 SP | 4.2% | ⬜ |
| [5 — Fixes of the first version](./flow-5-fixes-of-the-first-version.md) | `0.1.1` | seamless | 14 SP | 4% | ✅ |
| [6 — The service opened to everyone](./flow-6-service-opened-to-everyone.md) | `0.2.1`, `0.2.2`, `0.2.3`, `0.2.4`, `0.2.5`, `0.2.6`, `0.2.7`, `0.2.8`, `0.2.9`, `0.2.10` | seamless | 530 SP | 128.6% | ⏸ |
| [7 — Telegram channels as sources](./flow-7-telegram-channels-as-sources.md) | `0.2.11` | seamless | 27 SP | 10.1% | ⬜ |
<!-- flows-index:end -->
