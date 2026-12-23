---
name: run-flow-waves
description: Use when the owner asks to run or continue a flow by waves ("Run flow N by waves"), when they ask to run or continue one ("Run flow N", "Continue flow N") and the project's default (`waves.default` in `harness-custom.json`) or the flow's own switch says waves, to start its independent steps and tasks at once, row by row.
invocation: auto
---

# Run a flow by waves

A stand-in of this project (I-145) for the framework's request harness-framework#278, dropped when a version of the framework brings waves. It **extends the procedure `run-flow` and changes none of it**: the decision levels, the stops, the hard limits, what the owner keeps, the executors and their fallbacks, the usage gate, the measures and the entry forms of the log are those of `run-flow`. This procedure decides only what starts next, and how many at once.

## The map and its switch

- **A wave map** lies beside a flow file, as `<flow file without .md>.waves.json` (flow 6's is `docs/development-plan/flows/flow-6-service-opened-to-everyone.waves.json`): its `rows` in order, the `areas` it states, and its switch `waves`, `on` or `off`.
- **A unit** is a whole step, or one task or issue id of a `tasks` step. **The rule of a row:** no unit needs another of the same row or of a later row (a step's `Needs`, followed through, and a task's prerequisites, the `Needs` field of its file); no two units of a row change the same area; a `cut`, and a unit of a step that stops for the owner, stand alone. A unit that is done is past and is not held to the order.
- **The areas** are named by feature, not by app: the part of an app or a package that a unit changes (`web: theme`, `api: sign-up`, `modules: notifications`), a specification file (`docs/product/<file>.md`) only when the unit rewrites a section of it, `deploy`, and `tooling: <tool>` (the hooks, the CI, the project's tools). Two units of a row may still touch the same shared file (the message files, the generated API client, `REQUIRED_MIGRATION` and the migration chain, the landing page, a specification file, the plan's generated pages): that is a Git conflict the later unit resolves by merging the integration branch, never a reason for another row. The map states the areas of every unit that shares a row; the command reads them from a task's file only when the file names paths.
- **Wide rows** (the owner's decision of 2026-12-22, flow 6): a map puts as many units in a row as their real prerequisites allow, up to six at once, the number of workers this machine runs side by side (Docker and the push hook's tests). A step's `Needs` names only what its tasks truly need: a step written for the steps mode that needs the whole step before it is relaxed to its tasks' prerequisites when the map is made (a D2 decision of `run-flow`, logged), and a release's cut stays the one hard boundary between the units of two releases. The weekly window is not a reason for narrow rows: the gate still stops a wave that does not fit, and a reset of the window is the owner's.
- **The steps stay the flow's record.** The flow file, its State column, `harness flow status` and the log work as they do without waves. The map is a view over them: switching it converts nothing, and the flow goes on from where the other mode left it. Without a map, or with its map off, `run-flow` runs the flow as it always does.
- **The command:** `npm run --silent flow-waves -- <n>` (its status names the mode the flow runs in, the project's default and the row limit) prints the current wave, the units running now (a `**Unit:**` of a "step started" entry that no "step ended" entry of the same unit follows), the units that can start now and the held ones (a unit whose step is ⏸ or ⛔ holds up only what needs it, as in the steps mode); `--check` holds the rule; `--plan` proposes a map of what the flow has left, wide: rows of up to `waves.rowLimit` units, the areas named by feature from the paths of a task's file (`apps/web/src/components/landing` → `web: landing`; the message files, the generated client, the migration chain, `REQUIRED_MIGRATION` and the plan's generated pages are never an area), a task's stated areas first, and the step `Needs` wider than their tasks' prerequisites listed for you to relax (`--write` saves the map, keeping the switch and the stated areas); `--check` also refuses a row over the row limit that has no unit done; `--switch on|off`; `--gate` sums the wave against the usage windows; `npm run --silent flow-waves -- --default on|off` sets the project's default (below).
- **The map is kept in step.** The documentation checks of the push gate and of the CI (the project check `wave maps in step with their flows`, `tools/flow-waves/maps-in-step.mjs`) run `--check` on every flow whose map is on, whenever a flow file, a map, a phase file, an issue file or the releases file changes: a change of a flow's scope without its map is refused, naming the flow, the unit and the fix. A map that is off, and a flow without a map, are not held.

## The mode of a run

The project's own settings are in `harness-custom.json` at the root (`waves.default`, `off` or `on`, and `waves.rowLimit`, 6; the tools read them through `tools/harness-custom/custom.mjs`). The owner's words choose the mode of a run:

| The owner says | The flow runs | Before row 1 or step 1 |
| -------------- | ------------- | ---------------------- |
| "Run flow N" | by the project's default, `waves.default` | by waves: as for "by waves" below; by steps: as for "by steps" below |
| "Run flow N by steps" | by steps, whatever the default | the flow's map is switched off if it is on (`--switch off`), a D0 decision in the log |
| "Run flow N by waves" | by waves, whatever the default | a flow with no map gets one made the wide way (`--plan --write`, the rule of wide rows above), checked (`--check`), switched on (`--switch on`) and logged as a D2 decision; a map that is off is checked and switched on, a D0 decision |
| "Continue flow N" | in the mode the flow's log says it runs in (the running entry's `**Steps:**` field, "by waves, from row <r>" or by steps) | nothing changes |

A flow's own switch (`waves` in its map) records the mode the flow runs in now; the default decides only the run that starts a flow. `--default on|off` changes the default and nothing else: a flow that runs goes on in its mode.

## Steps

1. **Claim** as `run-flow` step 1; the running entry's `**Steps:**` field says "by waves, from row <r>".
2. **Check the map:** `npm run --silent flow-waves -- <n> --check`. A refused map is fixed before anything starts: moving units between rows, or stating areas, is a D0 decision; a change of what the steps hold is the D2 decision of `run-flow`. A pull request that changes the flow's steps (a step inserted or split, its `Needs`) changes the map with them, and `--check` passes on it.
3. **Pick the wave:** `npm run --silent flow-waves -- <n>`. It reads the repository as `harness flow status` does; trust it over the State column, and correct the column as `run-flow` says.
4. **Gate the wave:** read the usage as `run-flow` step 3, then `npm run --silent flow-waves -- <n> --gate --five-hour <percent>@<reset> --weekly <percent>@<reset> --plan <subscription>`. It sums the estimates of the units that can start now (a unit's SP from its file, else its share of its step's) and says how many fit: start those first in the map's order; the rest wait for the next window. Only when none fits, log the "stop: usage" entry of `run-flow`.
5. **Start each unit** as `run-flow` step 4 starts a step, each with a worker and a worktree of its own, never a reused worker. The prompt of a whole step is `harness flow prompt <n> <step>`; a task unit takes the prompt of its step with the scope narrowed to its id ("you build <id> only, of step <step>; the other ids of the step are other workers'"). Log first the wave's start, then one "step started" entry per unit:
   - `### <date> <time> — decision D0: wave <r> started: <units>`, with `**Units:**` and `**Gate:**` (the sum, and how many fit);
   - `### <date> <time> — step <step> started`, its first field `**Unit:** <id>` (the step id for a whole step), then the fields of `run-flow`.
6. **Read each report as it comes**, by `run-flow` steps 5 to 7: log `step <step> ended: <status>` with `**Unit:** <id>`; a task unit ends `partial` while its step has other ids left, and the last one ends `done`. An escalation starts no more units; those running finish.
7. **Record** each unit as `run-flow` step 8 records a step: the State column of a step turns 🟡 when its first unit starts and ✅ when its last one is done.
8. **Next wave:** when every unit of the current row is done (held units aside), log `### <date> <time> — decision D0: wave <r> done; wave <r+1> next`, clear the wave's worktrees (step 9), and go on from step 3 without waiting for the clearing.
9. **Clear the wave's worktrees** (I-146): each unit's worktree takes about 1.2 GB, so a few waves would fill the disk. Hand the clearing to an agent of its own, a subagent or a session on a small model, started in your own worktree so that the command never takes it, with this brief: run `npm run --silent worktrees-clear -- <the worktree folders of the wave's ended units>` once, change nothing else, and report once what it prints. Name only units that have ended. The command removes a worktree only when it is in the worktrees folder, is not the main checkout nor the one it runs in, is not locked, no process but an idle session of the app (and its `disclaimer` wrapper, I-170) holds it as its folder, and it has no uncommitted change and no commit on no remote branch; an ignored env file never keeps it (the main checkout holds the owner's env files) and is never opened, and the report notes one whose name the main checkout lacks. It deletes a local branch only when merged (in the integration branch, or by a merged pull request with the same head), never a remote one, and prunes git's list. Log its report in one line (removed, kept and why, the free space before and after) in the wave's end entry, or in the next wave's start entry when it ends later. In the steps mode, the same command may clear the worktree of a step whose worker has ended.

## Switching

- **To steps** at any point: `npm run --silent flow-waves -- <n> --switch off`, a D0 decision in the log. The units that run finish as they are; then `run-flow` step 2 picks the next step from the repository.
- **To waves** at any point: `--switch on`, a D0 decision in the log, then `--check` and step 3 above: the current wave is read from the repository, so what the steps did is not done again.

## What the stand-in does not do

- `harness flow status` names a step left open by the newest "step started" entry only; while a wave runs, the waves command, which reads the repository, is the one to trust.
- The usage samples of units that run at once overlap, so the calibration of `run-flow` counts them as polluted.
- `harness flow check` holds the headings of the log; the map is held by `--check` and by the unit tests of the command, not by CI against the flow.
