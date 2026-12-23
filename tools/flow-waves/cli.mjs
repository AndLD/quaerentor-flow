#!/usr/bin/env node
// `npm run --silent flow-waves -- --default on|off` sets the project's default mode (`waves.default` of harness-custom.json, I-158).
// `npm run --silent flow-waves -- <n> [status | --check | --plan [--write] | --switch on|off | --gate --five-hour <p>@<reset> --weekly <p>@<reset> [--plan <subscription>]]`
// (I-145): the waves of flow <n>, read from the repository as `harness flow status` reads it. The names follow the framework's request
// (harness-framework#278: `harness flow waves <n> --plan | --check | status`), so that dropping this stand-in for the framework's command is a rename.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planFacts } from '../../harness/tools/lib/flow-check.mjs'
import { flowTruth, gatherFacts, logEntries } from '../../harness/tools/lib/flow-status.mjs'
import { localProfile } from '../../harness/tools/lib/flow-usage-check.mjs'
import {
  MAX_WAIT_MINUTES,
  SAFETY_FACTOR,
  estimateStep,
  estimateText,
  gateHeadline,
  gateStep,
  readingFromFlags,
  readingText,
  resolveSubscription,
  runtimeUsage
} from '../../harness/tools/lib/flow-usage.mjs'
import { readFlowsOf } from '../../harness/tools/lib/flows.mjs'
import { loadProfile } from '../../harness/tools/lib/profile.mjs'
import { ADAPTER_RUNTIMES } from '../../harness/tools/lib/runtimes.mjs'
import { CUSTOM_FILE, readCustom, withWavesDefault } from '../harness-custom/custom.mjs'
import {
  checkMap,
  mapFileOf,
  parseMap,
  proposeMap,
  readTaskFile,
  resolveUnit,
  runningUnits,
  statusLines,
  unitSp,
  waveContext,
  waveGate,
  waveStatus,
  withSwitch
} from './waves.mjs'

const USAGE = [
  'Usage: npm run --silent flow-waves -- <flow> [action]',
  '  status (the default)   the current wave, the units that can start now, and the next step by steps',
  '  --check                the map against the rule of a row (exit 1 on a problem)',
  '  --plan [--write]       a proposed map of what the flow has left (--write saves it beside the flow, keeping its switch and its areas)',
  '  --switch on|off        run the flow by waves or by steps; nothing else changes',
  '       (no flow) --default on|off   the project\'s default mode of "Run flow N" (waves.default of harness-custom.json)',
  '  --gate --five-hour <percent>@<reset> --weekly <percent>@<reset> [--plan <subscription>]   the sum of the current wave against the usage windows (with --gate, --plan names the subscription, as in `harness flow gate`)'
].join('\n')

/** The words and flags of a command line: `--name value` and `--name` alone. */
export function parseArgs(argv) {
  const words = []
  const flags = {}
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (!arg.startsWith('--')) words.push(arg)
    else if (
      index + 1 < argv.length &&
      !argv[index + 1].startsWith('--') &&
      (!['--check', '--plan', '--write', '--gate'].includes(arg) || (arg === '--plan' && argv.includes('--gate')))
    )
      flags[arg.slice(2)] = argv[++index]
    else flags[arg.slice(2)] = true
  }
  return { words, flags }
}

// The file of an id of the plan: a task's beside its phase's index, an issue's in the queue or its archive; null without one
function taskFilePath(root, plan, id) {
  if (id.startsWith('I-')) {
    const dir = plan.queue?.dir
    if (!dir) return null
    return [join(root, dir, `${id}.md`), join(root, dir, 'archived', `${id}.md`)].find(existsSync) ?? null
  }
  const phase = plan.phases.find((each) => each.number === Number(id.split('.')[0]))
  if (!phase?.file) return null
  const path = join(root, dirname(phase.file), `${id}.md`)
  return existsSync(path) ? path : null
}

// The remote branches of the repository as Git has them (`origin/feature/13.6-x`); none when Git cannot say
function remoteBranches(root) {
  try {
    return execFileSync('git', ['branch', '-r', '--format=%(refname:short)'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
      .split('\n')
      .filter(Boolean)
  } catch {
    return []
  }
}

/** What the command reads of a repository: the flow, its map file, and the context of the waves. */
export function readRepository(root, number) {
  const profile = loadProfile(root)
  const read = readFlowsOf(root, profile)
  const flow = read?.flows.find((each) => each.number === number)
  if (!flow) throw new Error(`There is no flow ${number}.`)
  const plan = planFacts({ root, profile })
  const facts = gatherFacts({ root, profile, plan })
  const logPath = join(root, read.dir, flow.file.replace(/\.md$/, '.log.md'))
  const logText = existsSync(logPath) ? readFileSync(logPath, 'utf8') : ''
  const entries = logEntries(logText)
  const truth = flowTruth(flow, facts, entries)
  const tasks = new Map()
  const ctx = waveContext({
    flow,
    facts,
    truth,
    tasks,
    entries,
    running: runningUnits(logText),
    branches: remoteBranches(root)
  })
  for (const id of [...ctx.builds.values()].flat()) {
    const path = taskFilePath(root, plan, id)
    if (path) tasks.set(id, readTaskFile(readFileSync(path, 'utf8')))
  }
  return { root, profile, flow, ctx, mapPath: join(root, read.dir, mapFileOf(flow.file)) }
}

async function formatted(path, text) {
  const prettier = await import('prettier')
  const options = (await prettier.resolveConfig(path)) ?? {}
  return prettier.format(text, { ...options, filepath: path })
}

/**
 * The report of the gate for the units that can start now (`entries`: id, SP and estimate of each), read against the usage given by the flags
 * (`--five-hour`, `--weekly`, `--cost`) and the flow's `settings.usage`. A flag that does not parse is an error (exit 2), as in `harness flow gate`.
 */
export function gateReport({ entries, flags, settings = {}, now = new Date() }) {
  const { reading, errors } = readingFromFlags(flags)
  if (errors.length) return { lines: errors, code: 2 }
  if (!entries.length) return { lines: ['No unit of the current wave can start now.'], code: 0 }
  const result = waveGate(entries, (estimate) =>
    gateStep({
      estimate,
      reading,
      stopAt: settings.stopAt ?? {},
      factor: settings.safetyFactor ?? SAFETY_FACTOR,
      now: flags.at ?? now,
      maxWaitMinutes: settings.maxWaitMinutes ?? MAX_WAIT_MINUTES
    })
  )
  return {
    lines: [
      ...entries.map((entry) => `  ${entry.id}: ${entry.sp} SP, ${estimateText(entry.estimate)}`),
      `The wave's units that can start now: ${estimateText(result.sum)} in all.`,
      gateHeadline(result.whole),
      `Usage read: ${readingText(reading)}.`,
      ...result.whole.reasons.map((reason) => `  - ${reason}`),
      `Fit now: ${result.fit} of ${entries.length}${
        result.fit
          ? ` (${entries
              .slice(0, result.fit)
              .map((entry) => entry.id)
              .join(', ')})`
          : ''
      }; the rest waits for the next window.`
    ],
    code: 0
  }
}

// The estimate of each unit that can start now, as `harness flow gate` estimates a step, with the unit's SP
function gateLines(repo, status, flags) {
  const { flow, profile, root, ctx } = repo
  const { usage } = runtimeUsage(profile, ADAPTER_RUNTIMES)
  const subscription = resolveSubscription({
    flow,
    local: localProfile(root),
    plan: typeof flags.plan === 'string' ? flags.plan : null,
    usage
  })
  const entries = status.startNow.map((each) => {
    const unit = resolveUnit(each.id, ctx)
    const sp = unitSp(unit, ctx)
    return {
      id: each.id,
      sp,
      estimate: estimateStep({ step: { ...unit.step, sp }, profile, usage, subscription: subscription.id })
    }
  })
  return gateReport({ entries, flags, settings: flow.settings.usage ?? {} })
}

/**
 * The lines that name the mode of a flow's run: the flow's own switch (what it runs in now, `null` without a map) and the project's default, which
 * the next "Run flow N" follows (`waves.default` of harness-custom.json).
 */
export function modeLines(number, waves, custom) {
  const own =
    waves === null
      ? `Flow ${number} has no wave map: it runs by steps.`
      : `Flow ${number} runs by ${waves === 'on' ? 'waves' : 'steps'} (its map is ${waves}).`
  return [
    own,
    `The project's default for "Run flow N": by ${custom.waves.default === 'on' ? 'waves' : 'steps'} (waves.default of ${CUSTOM_FILE}); a row holds up to ${custom.waves.rowLimit} units (waves.rowLimit).`
  ]
}

// `--default on|off`: sets the project's default and says what the next "Run flow N" does
async function setDefault(root, mode) {
  if (!['on', 'off'].includes(mode)) return { lines: ['--default takes "on" or "off".', USAGE], code: 2 }
  const custom = withWavesDefault(readCustom(root), mode)
  const path = join(root, CUSTOM_FILE)
  writeFileSync(path, await formatted(path, `${JSON.stringify(custom)}\n`))
  return {
    lines: [
      `The project's default: waves ${mode}. "Run flow N" runs by ${mode === 'on' ? 'waves' : 'steps'}; "Run flow N by steps" and "Run flow N by waves" run as they say.`
    ],
    code: 0
  }
}

/** Runs the command; returns `{ lines, code }`. */
export async function run(argv, root = process.cwd()) {
  const { words, flags } = parseArgs(argv)
  if (flags.default !== undefined) return words.length ? { lines: [USAGE], code: 2 } : setDefault(root, flags.default)
  const number = Number(words[0])
  if (!Number.isInteger(number) || words.length > 2 || (words[1] && words[1] !== 'status'))
    return { lines: [USAGE], code: 2 }
  const repo = readRepository(root, number)
  const text = existsSync(repo.mapPath) ? readFileSync(repo.mapPath, 'utf8') : null
  const parsed = text === null ? null : parseMap(text, number)
  if (flags.plan && !flags.gate) {
    const stated = parsed?.map?.areas ?? {}
    const { rowLimit } = readCustom(root).waves
    const { map, alone, wide } = proposeMap(repo.ctx, { stated, waves: parsed?.map?.waves ?? 'off', rowLimit })
    const json = await formatted(
      repo.mapPath,
      `${JSON.stringify({ ...(parsed?.map?.about ? { about: parsed.map.about } : {}), ...map })}\n`
    )
    const notes = alone.length
      ? [`Alone for want of their areas (state them in "areas" to let them share a row): ${alone.join(', ')}.`]
      : []
    if (wide.length)
      notes.push(
        "Step Needs wider than their tasks' prerequisites (relax them in the flow, a D2 decision of `run-flow`):",
        ...wide.map((each) => `  - ${each.why}`)
      )
    if (flags.write) writeFileSync(repo.mapPath, json)
    return { lines: [json.trimEnd(), ...notes, ...(flags.write ? [`Written to ${repo.mapPath}.`] : [])], code: 0 }
  }
  if (text === null)
    return {
      lines: [
        `Flow ${number} has no wave map (${repo.mapPath}); it runs by steps. --plan proposes one.`,
        ...modeLines(number, null, readCustom(root)).slice(1)
      ],
      code: 0
    }
  if (!parsed.map) return { lines: parsed.problems.map((problem) => `${repo.mapPath}: ${problem}`), code: 1 }
  if (typeof flags.switch === 'string') {
    const map = withSwitch(parsed.map, flags.switch)
    writeFileSync(repo.mapPath, await formatted(repo.mapPath, `${JSON.stringify(map)}\n`))
    return {
      lines: [
        `Flow ${number}: waves ${map.waves}. Nothing else changed: the flow goes on from the repository's state.`
      ],
      code: 0
    }
  }
  const problems = checkMap(parsed.map, repo.ctx, { rowLimit: readCustom(root).waves.rowLimit })
  if (problems.length)
    return {
      lines: [`The map of flow ${number} breaks the rule of a row:`, ...problems.map((problem) => `  - ${problem}`)],
      code: 1
    }
  if (flags.check)
    return { lines: [`The map of flow ${number} keeps the rule of a row (${parsed.map.rows.length} rows).`], code: 0 }
  const status = waveStatus(parsed.map, repo.ctx)
  if (flags.gate) return gateLines(repo, status, flags)
  const rows = parsed.map.rows.map((row, index) => `  ${index + 1}. ${row.join(', ')}`)
  return {
    lines: [
      ...statusLines(status, repo.flow),
      ...modeLines(number, parsed.map.waves, readCustom(root)),
      'Rows:',
      ...rows
    ],
    code: 0
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const { lines, code } = await run(process.argv.slice(2))
    process.stdout.write(`${lines.join('\n')}\n`)
    process.exitCode = code
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
