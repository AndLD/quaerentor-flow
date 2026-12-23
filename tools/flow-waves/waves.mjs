// The waves of a flow (I-145): a stand-in of the project for the framework's request harness-framework#278, dropped when a version of the framework
// brings it. A wave map is an optional view over a flow's steps, kept in a file beside the flow (`<flow>.waves.json`): ordered rows of units, a unit
// being a whole step or one task or issue id of a `tasks` step. The steps stay the flow's record (its State column, `harness flow status`, its log):
// the map adds nothing to them, so a flow switches between waves and steps at any point and goes on from where the other mode left it.
// Pure functions on a flow that the framework's parser read, the facts of `harness flow status` and what the files of the tasks say; `cli.mjs` reads them.
import { ENTRY_HEADING } from '../../harness/tools/lib/flow-check.mjs'
import { stepIds } from '../../harness/tools/lib/flow-status.mjs'
import { DEFAULTS } from '../harness-custom/custom.mjs'

/** The two values of a map's switch, named as in the request (`waves: on|off`). */
export const SWITCH = Object.freeze(['on', 'off'])
/** The keys a map may hold. */
export const MAP_KEYS = Object.freeze(['about', 'flow', 'waves', 'rows', 'areas'])
/** The kinds of steps that build ids, whose ids may be units of their own. */
export const BUILDS = Object.freeze(['tasks', 'triage-fix'])
/** The kinds of steps that stand alone in their row, whatever their areas. */
export const ALONE_KINDS = Object.freeze(['cut', 'consumer-take', 'decision'])

const DONE = '✅'
const RUNNING = '🟡'
const HELD = Object.freeze(['⏸', '⛔'])

/** The states of a unit. */
export const UNIT = Object.freeze({
  done: 'done',
  running: 'running',
  held: 'held',
  ready: 'ready',
  waiting: 'waiting'
})

/** The file of the map of a flow file: `flow-6-x.md` → `flow-6-x.waves.json`. */
export const mapFileOf = (flowFile) => flowFile.replace(/\.md$/, '.waves.json')

/** The map in `text`: `{ map, problems }`; `map` is null when the text is not a map. */
export function parseMap(text, flowNumber) {
  let map
  try {
    map = JSON.parse(text)
  } catch (error) {
    return { map: null, problems: [`the map is not JSON: ${error.message}`] }
  }
  if (typeof map !== 'object' || map === null || Array.isArray(map))
    return { map: null, problems: ['the map is not an object'] }
  const problems = []
  const extra = Object.keys(map).filter((key) => !MAP_KEYS.includes(key))
  if (extra.length)
    problems.push(`the map has keys it does not know: ${extra.join(', ')} (it holds ${MAP_KEYS.join(', ')})`)
  if (flowNumber !== undefined && map.flow !== flowNumber)
    problems.push(`the map says flow ${map.flow}, but it lies beside flow ${flowNumber}`)
  if (!SWITCH.includes(map.waves)) problems.push(`"waves" is ${JSON.stringify(map.waves)}, not "on" or "off"`)
  const rowsOk =
    Array.isArray(map.rows) &&
    map.rows.every((row) => Array.isArray(row) && row.length && row.every((unit) => typeof unit === 'string' && unit))
  if (!rowsOk) problems.push('"rows" is not a list of rows, each a list of one or more unit ids')
  const areas = map.areas ?? {}
  const areasOk =
    typeof areas === 'object' &&
    !Array.isArray(areas) &&
    Object.values(areas).every((list) => Array.isArray(list) && list.every((area) => typeof area === 'string' && area))
  if (!areasOk) problems.push('"areas" is not an object of unit ids, each a list of areas')
  return problems.length ? { map: null, problems } : { map: { ...map, areas }, problems }
}

/**
 * The units that workers build now, from the flow's log: the `**Unit:**` of each "step started" entry that no "step ended" entry of the same unit follows.
 * An entry without the field stands for its step's id; a field may list several units, separated by commas.
 */
export function runningUnits(logText) {
  const from = (logText ?? '').search(/^## Entries\b/m)
  const running = new Set()
  if (from < 0) return running
  let fenced = false
  let current = null
  const close = () => {
    if (!current) return
    const units = current.units.length ? current.units : [current.step]
    for (const unit of units) {
      if (current.started) running.add(unit)
      else running.delete(unit)
    }
  }
  for (const line of logText.slice(from).split('\n')) {
    if (/^```/.test(line)) fenced = !fenced
    if (fenced) continue
    if (line.startsWith('### ')) {
      close()
      const found = line.match(ENTRY_HEADING)
      const step = found?.[4] ?? found?.[5] ?? null
      current = step ? { step, started: found[4] !== undefined, units: [] } : null
    } else if (current) {
      const unit = line.match(/^\s*-\s*\*\*Unit:\*\*\s*([^·\n]+)/)?.[1]
      if (unit)
        current.units = unit
          .split(',')
          .map((each) => each.trim())
          .filter(Boolean)
    }
  }
  close()
  return running
}

/**
 * The context the other functions read: the flow, the facts of `gatherFacts`, the truth of `flowTruth` (its steps carry the state to go by), `tasks`, a map
 * of an id to what its file says (`{ needs: string[], sp: number | null, areas: string[] }`), absent for an id without a file, and the entries of the log
 * (`logEntries`), whose "step started" entries without an end name the steps that workers build now, `running`, the units that they build (`runningUnits`), and
 * `branches`, the remote branches: an id with a branch of its own (`branchedIds`) is claimed by a worker, whatever the plan's files say.
 */
export function waveContext({
  flow,
  facts,
  truth,
  tasks = new Map(),
  entries = [],
  running = new Set(),
  branches = []
}) {
  const builds = new Map(flow.steps.map((step) => [step.id, BUILDS.includes(step.kind) ? stepIds(step, facts) : []]))
  const owner = new Map()
  for (const step of flow.steps) for (const id of builds.get(step.id)) if (!owner.has(id)) owner.set(id, step)
  const stateOf = new Map(truth.steps.map((each) => [each.id, each.state]))
  const open = new Set()
  for (const entry of entries) {
    if (entry.kind === 'started') open.add(entry.step)
    if (entry.kind === 'ended') open.delete(entry.step)
  }
  const worked = new Set(
    flow.steps.filter((step) => step.state === RUNNING || open.has(step.id)).map((step) => step.id)
  )
  const branched = branchedIds(branches, [...builds.values()].flat())
  return { flow, facts, truth, tasks, builds, owner, stateOf, worked, running, branched }
}

/** The unit an id of a map names: a step (`{ kind: 'step' }`) or an id that a step builds (`{ kind: 'task' }`); null when the flow has neither. */
export function resolveUnit(id, ctx) {
  const step = ctx.flow.steps.find((each) => each.id === id)
  if (step) return { id, kind: 'step', step, ids: ctx.builds.get(id) }
  const owner = ctx.owner.get(id)
  return owner ? { id, kind: 'task', step: owner, ids: [id] } : null
}

/** Whether an id is done, as the status reads it: marked ✅ and not missing from the merged pull requests. */
export function idDone(id, facts) {
  return facts.statuses.get(id) === DONE && (facts.merged === null || facts.merged.has(id))
}

/**
 * The ids of `ids` that have a branch of their own among the remote branches `refs` (`origin/feature/13.6-search`, `origin/bugfix/I-157-x`): a worker has
 * claimed them, so the id is started whatever the plan's files say.
 */
export function branchedIds(refs, ids) {
  const escaped = (id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new Set(ids.filter((id) => refs.some((ref) => new RegExp(`/${escaped(id)}-`).test(ref))))
}

// An id is started by its 🟡 mark, by a branch of its own, or by the log; never by a merged pull request that names it: a record of the plan carries
// `Plan: <id>` for an id that no worker touched (I-157)
const idStarted = (id, ctx) => ctx.facts.statuses.get(id) === RUNNING || ctx.branched.has(id) || ctx.running.has(id)
const stepDone = (stepId, ctx) => ctx.stateOf.get(stepId) === DONE

/** Whether a unit is done: a step by the state to go by, an id by its mark and its merged pull request. */
export function unitDone(unit, ctx) {
  return unit.kind === 'step' ? stepDone(unit.id, ctx) : idDone(unit.id, ctx.facts)
}

/** Whether a unit stands alone in its row: a cut (or another step that builds nothing), and any unit of a step that stops for the owner. */
export const standsAlone = (unit) => ALONE_KINDS.includes(unit.step.kind) || unit.step.stopsFor !== null

// The steps a step needs, through every step between: the `Needs` column followed to its end
function stepNeedsOf(step, flow) {
  const seen = new Set()
  const visit = (id) => {
    const each = flow.steps.find((candidate) => candidate.id === id)
    for (const need of each?.needs ?? [])
      if (!seen.has(need)) {
        seen.add(need)
        visit(need)
      }
  }
  visit(step.id)
  return [...seen]
}

/**
 * What a unit needs done before it starts: `{ kind: 'step' | 'id', id, why }`. The steps its step needs (the `Needs` column, followed through), and the
 * prerequisites that the files of its ids state, except the ids of the unit itself.
 */
export function requirementsOf(unit, ctx) {
  const own = new Set(unit.ids)
  const steps = stepNeedsOf(unit.step, ctx.flow).map((id) => ({
    kind: 'step',
    id,
    why: `step ${unit.step.id} needs step ${id}`
  }))
  const ids = unit.ids.flatMap((id) =>
    (ctx.tasks.get(id)?.needs ?? [])
      .filter((need) => !own.has(need))
      .map((need) => ({ kind: 'id', id: need, why: `${id} needs ${need}` }))
  )
  return [...steps, ...ids]
}

const requirementDone = (requirement, ctx) =>
  requirement.kind === 'step' ? stepDone(requirement.id, ctx) : idDone(requirement.id, ctx.facts)

// The units of `units` that carry a requirement: the step itself or the units of its ids; the id itself or the step unit that holds it
function carriersOf(requirement, units) {
  return units.filter((unit) =>
    requirement.kind === 'step'
      ? unit.step.id === requirement.id
      : unit.id === requirement.id || (unit.kind === 'step' && unit.ids.includes(requirement.id))
  )
}

/** The areas of a unit: those the map states, else those its files name (a step's are the union of its ids'); null when they are not known. */
export function areasOf(unit, ctx, stated = {}) {
  if (stated[unit.id]?.length) return [...new Set(stated[unit.id])]
  const of = (id) =>
    stated[id]?.length ? stated[id] : ctx.tasks.get(id)?.areas?.length ? ctx.tasks.get(id).areas : null
  if (unit.kind === 'task') return of(unit.id) ? [...new Set(of(unit.id))] : null
  if (!unit.ids.length) return null
  const each = unit.ids.map(of)
  return each.every(Boolean) ? [...new Set(each.flat())] : null
}

/**
 * The problems of a map by the rule of a row (I-145): its ids are units of the flow, each once; every step that is not done is held, whole or by the ids it
 * has left; no unit needs one of its own row or of a later row; no two units of a row share an area; a cut, and a unit of a step that stops for the
 * owner, stand alone; a row with no unit done holds at most `rowLimit` units (`waves.rowLimit` of `harness-custom.json`, six by default). A unit that is done is
 * past and is not held to the order.
 */
export function checkMap(map, ctx, { rowLimit = DEFAULTS.waves.rowLimit } = {}) {
  const problems = []
  const units = []
  const rowOf = new Map()
  map.rows.forEach((row, index) => {
    for (const id of row) {
      const unit = resolveUnit(id, ctx)
      if (!unit)
        problems.push(
          `row ${index + 1}: "${id}" is neither a step of flow ${ctx.flow.number} nor an id of one of its steps`
        )
      else if (rowOf.has(id)) problems.push(`row ${index + 1}: ${id} is already in row ${rowOf.get(id) + 1}`)
      else {
        rowOf.set(id, index)
        units.push({ ...unit, row: index })
      }
    }
  })
  for (const unit of units.filter((each) => each.kind === 'task'))
    if (rowOf.has(unit.step.id)) problems.push(`the map holds step ${unit.step.id} and its id ${unit.id} both`)
  for (const step of ctx.flow.steps) {
    if (stepDone(step.id, ctx) || rowOf.has(step.id)) continue
    const left = ctx.builds.get(step.id).filter((id) => !idDone(id, ctx.facts))
    const missing = left.filter((id) => !rowOf.has(id))
    if (!left.length) problems.push(`step ${step.id} is not done, and the map does not hold it`)
    else if (missing.length)
      problems.push(`step ${step.id} is not done, and the map holds neither it nor its ids ${missing.join(', ')}`)
  }
  for (const unit of units) {
    if (unitDone(unit, ctx)) continue
    for (const requirement of requirementsOf(unit, ctx)) {
      if (requirementDone(requirement, ctx)) continue
      const carriers = carriersOf(requirement, units).filter((each) => !unitDone(each, ctx) && each.id !== unit.id)
      if (!carriers.length) {
        problems.push(
          `${unit.id} needs ${requirement.id} (${requirement.why}), which is not done and which no unit of the map builds`
        )
        continue
      }
      for (const carrier of carriers) {
        if (carrier.row === unit.row)
          problems.push(`row ${unit.row + 1}: ${unit.id} needs ${carrier.id} of the same row (${requirement.why})`)
        else if (carrier.row > unit.row)
          problems.push(
            `row ${unit.row + 1}: ${unit.id} needs ${carrier.id}, which comes later, in row ${carrier.row + 1} (${requirement.why})`
          )
      }
    }
  }
  map.rows.forEach((row, index) => {
    const members = units.filter((unit) => unit.row === index)
    if (members.length > rowLimit && !members.some((unit) => unitDone(unit, ctx)))
      problems.push(
        `row ${index + 1}: it holds ${members.length} units, over the row limit of ${rowLimit} (waves.rowLimit)`
      )
    if (members.length < 2) return
    for (const unit of members.filter(standsAlone))
      problems.push(
        `row ${index + 1}: ${unit.id} stands alone in its row (${unit.step.stopsFor ? `step ${unit.step.id} stops for the owner` : `a ${unit.step.kind} step`})`
      )
    const known = []
    for (const unit of members) {
      const areas = areasOf(unit, ctx, map.areas)
      if (!areas)
        problems.push(`row ${index + 1}: the areas of ${unit.id} are not known; state them in the map's "areas"`)
      else known.push({ unit, areas })
    }
    for (let a = 0; a < known.length; a++)
      for (let b = a + 1; b < known.length; b++) {
        const shared = known[a].areas.filter((area) => known[b].areas.includes(area))
        if (shared.length)
          problems.push(
            `row ${index + 1}: ${known[a].unit.id} and ${known[b].unit.id} both change ${shared.join(', ')}`
          )
      }
  })
  for (const id of Object.keys(map.areas ?? {}))
    if (!resolveUnit(id, ctx))
      problems.push(`"areas" names "${id}", which is neither a step nor an id of flow ${ctx.flow.number}`)
  return problems
}

/** The state of a unit: done, running, held (its step is marked ⏸ or ⛔, whatever its ids show), ready (it can start) or waiting (for what it needs). */
export function unitState(unit, ctx) {
  if (unitDone(unit, ctx)) return { state: UNIT.done, waitingFor: [] }
  const stepState = ctx.stateOf.get(unit.step.id)
  if (HELD.includes(stepState) || HELD.includes(unit.step.state)) return { state: UNIT.held, waitingFor: [] }
  const started =
    unit.kind === 'step'
      ? unit.ids.length
        ? unit.step.state === RUNNING ||
          ctx.worked.has(unit.id) ||
          unit.ids.some((id) => idDone(id, ctx.facts) || idStarted(id, ctx))
        : stepState === RUNNING
      : idStarted(unit.id, ctx)
  if (started || ctx.running.has(unit.id)) return { state: UNIT.running, waitingFor: [] }
  const waitingFor = requirementsOf(unit, ctx)
    .filter((requirement) => !requirementDone(requirement, ctx))
    .map((requirement) => requirement.id)
  return { state: waitingFor.length ? UNIT.waiting : UNIT.ready, waitingFor: [...new Set(waitingFor)] }
}

/**
 * Where a flow stands by its map: `{ waves, rows, current, startNow, running, held, finished, nextStep }`. The current wave is the first row with a unit that
 * is neither done nor held: a unit whose step waits for the owner holds up only the units that need it, as a step does in the steps mode. `nextStep` is what
 * the steps mode picks (`harness flow status`), so a switch either way reads the same repository.
 */
export function waveStatus(map, ctx) {
  const rows = map.rows.map((row, index) => ({
    index,
    units: row.map((id) => {
      const unit = resolveUnit(id, ctx)
      return { id, step: unit.step.id, ...unitState(unit, ctx) }
    })
  }))
  const current = rows.find((row) => row.units.some((unit) => ![UNIT.done, UNIT.held].includes(unit.state))) ?? null
  const upTo = current ? current.index : rows.length - 1
  const held = rows
    .filter((row) => row.index <= upTo)
    .flatMap((row) => row.units.filter((unit) => unit.state === UNIT.held))
  return {
    waves: map.waves,
    rows,
    current,
    startNow: current ? current.units.filter((unit) => unit.state === UNIT.ready) : [],
    running: current ? current.units.filter((unit) => unit.state === UNIT.running) : [],
    held,
    finished: current === null && !held.length,
    nextStep: ctx.truth.next?.id ?? null
  }
}

const describe = (unit) =>
  unit.state === UNIT.waiting ? `${unit.id} waits for ${unit.waitingFor.join(', ')}` : `${unit.id} ${unit.state}`

/** The lines of a status: the mode, the current wave and what can start now, then the steps mode's next step. */
export function statusLines(status, flow) {
  const lines = [`Flow ${flow.number}: waves ${status.waves}; the map has ${status.rows.length} rows.`]
  if (status.waves === 'off')
    lines.push(
      `The flow runs by steps: next step ${status.nextStep ?? 'none'} (\`harness flow status ${flow.number}\`). Switch on with --switch on; the waves go on from the repository's state.`
    )
  if (status.current) {
    lines.push(
      `Current wave: row ${status.current.index + 1} of ${status.rows.length}: ${status.current.units.map(describe).join('; ')}.`
    )
    lines.push(`Running now: ${status.running.map((unit) => unit.id).join(', ') || 'none'}.`)
    lines.push(`Can start now: ${status.startNow.map((unit) => unit.id).join(', ') || 'none'}.`)
    const next = status.rows[status.current.index + 1]
    if (next) lines.push(`Next wave: row ${next.index + 1}: ${next.units.map((unit) => unit.id).join(', ')}.`)
  } else
    lines.push(
      status.finished ? 'Every unit of the map is done.' : 'No wave can start: what is left waits for the owner.'
    )
  if (status.held.length)
    lines.push(
      `Held (their steps wait for the owner or are blocked; they hold up only what needs them): ${status.held.map((unit) => `${unit.id} (step ${unit.step})`).join(', ')}.`
    )
  if (status.waves === 'on')
    lines.push(
      `By steps, the next step would be ${status.nextStep ?? 'none'}; switch off with --switch off, and the steps go on from the same state.`
    )
  return lines
}

/**
 * A proposed map of what the flow has left. Each step that is not done is split into its ids when it builds them, does not stop for the owner and has no
 * worker yet (a step marked 🟡, or started in the log and not ended, stays whole: its worker builds it); else it stays whole. The units are placed by what they need (a unit before what needs it,
 * in the order of the flow), each in the first row after its needs where it shares no area and that no lone unit holds, else in a new row at the end; a
 * cut, a unit of a step that stops for the owner, and a unit whose areas are not known get a row of their own. A step none of whose ids shares a row is put
 * back whole, at the row of its first or its last id where the rule still holds, so that one worker builds it. A row holds up to `rowLimit` units (wide rows: the
 * owner's decision of 2026-12-22). Returns `{ map, alone, wide }`, `alone` the units alone for want of their areas, `wide` the step `Needs` that are wider than
 * their tasks' prerequisites (`wideNeeds`), for the orchestrator to relax.
 */
export function proposeMap(ctx, { stated = {}, waves = 'off', rowLimit = DEFAULTS.waves.rowLimit } = {}) {
  const units = []
  for (const step of ctx.flow.steps) {
    if (stepDone(step.id, ctx)) continue
    const left = ctx.builds.get(step.id).filter((id) => !idDone(id, ctx.facts))
    const split = BUILDS.includes(step.kind) && step.stopsFor === null && !ctx.worked.has(step.id)
    if (split && left.length) units.push(...left.map((id) => ({ id, kind: 'task', step, ids: [id] })))
    else units.push({ id: step.id, kind: 'step', step, ids: ctx.builds.get(step.id) })
  }
  const needed = (unit) =>
    requirementsOf(unit, ctx)
      .filter((requirement) => !requirementDone(requirement, ctx))
      .flatMap((requirement) => carriersOf(requirement, units))
      .filter((carrier) => carrier.id !== unit.id)
  const order = []
  const visit = (unit, path = new Set()) => {
    if (order.includes(unit)) return
    if (path.has(unit.id)) throw new Error(`the flow's needs go round in a circle through ${unit.id}`)
    needed(unit).forEach((carrier) => visit(carrier, new Set([...path, unit.id])))
    order.push(unit)
  }
  units.forEach((unit) => visit(unit))
  const rows = []
  const rowOf = new Map()
  const alone = []
  for (const unit of order) {
    const areas = areasOf(unit, ctx, stated)
    const lone = standsAlone(unit) || !areas
    if (!standsAlone(unit) && !areas) alone.push(unit.id)
    const from = Math.max(0, ...needed(unit).map((carrier) => rowOf.get(carrier.id) + 1))
    const fits = (row) =>
      !row.lone && !lone && row.ids.length < rowLimit && row.areas.every((area) => !areas.includes(area))
    let index = rows.findIndex((row, at) => at >= from && fits(row))
    if (index < 0) {
      index = rows.length
      rows.push({ ids: [], areas: [], lone })
    }
    rows[index].ids.push(unit.id)
    rows[index].areas.push(...(areas ?? []))
    rowOf.set(unit.id, index)
  }
  let list = rows.map((row) => row.ids)
  for (const step of ctx.flow.steps) {
    const own = list
      .map((row, at) => ({ row, at }))
      .filter(({ row }) => row.some((id) => ctx.owner.get(id) === step && id !== step.id))
    if (own.length < 2 || own.some(({ row }) => row.length > 1)) continue
    const rest = list.filter((_, at) => !own.some((each) => each.at === at))
    const candidates = [own[0].at, own.at(-1).at - own.length + 1].map((at) => [
      ...rest.slice(0, at),
      [step.id],
      ...rest.slice(at)
    ])
    const fit = candidates.find((rowsOf) => !checkMap({ rows: rowsOf, areas: stated }, ctx, { rowLimit }).length)
    if (fit) list = fit
  }
  const kept = new Set(list.flat().flatMap((id) => [id, ...(resolveUnit(id, ctx)?.ids ?? [])]))
  const areas = Object.fromEntries(Object.entries(stated).filter(([id]) => kept.has(id)))
  return {
    map: { flow: ctx.flow.number, waves, rows: list, areas },
    alone: alone.filter((id) => list.flat().includes(id)),
    wide: wideNeeds(ctx)
  }
}

/**
 * The `Needs` of the steps that build ids and are not done, wider than their tasks' prerequisites (`{ step, need, why }`): step S needs a step T that builds ids,
 * and no id of S needs an id of T. A step written for the steps mode needs the whole step before it; the map relaxes it to what its tasks truly need
 * (a D2 decision of `run-flow`). A cut, and any step that builds nothing, is a hard boundary and is never reported; nor is a step whose ids lack a file.
 */
export function wideNeeds(ctx) {
  const wide = []
  for (const step of ctx.flow.steps) {
    const ids = ctx.builds.get(step.id) ?? []
    if (stepDone(step.id, ctx) || !ids.length || ids.some((id) => !ctx.tasks.has(id))) continue
    const prerequisites = new Set(ids.flatMap((id) => ctx.tasks.get(id).needs))
    for (const need of step.needs) {
      const needed = ctx.flow.steps.find((each) => each.id === need)
      const built = ctx.builds.get(need) ?? []
      if (!needed || stepDone(need, ctx) || ALONE_KINDS.includes(needed.kind) || !built.length) continue
      if (built.some((id) => prerequisites.has(id))) continue
      wide.push({
        step: step.id,
        need,
        why: `step ${step.id} needs step ${need}, but none of ${ids.join(', ')} needs ${built.length > 3 ? `any of the ${built.length} ids of step ${need}` : built.join(', ')}`
      })
    }
  }
  return wide
}

/** The map with its switch set: the same map, nothing else changed (the steps keep the record, so a switch converts nothing). */
export const withSwitch = (map, value) => {
  if (!SWITCH.includes(value)) throw new Error(`a switch is "on" or "off", not "${value}"`)
  return { ...map, waves: value }
}

/** The SP of a unit: a step's from its row, an id's from its file, else its share of its step's SP. */
export function unitSp(unit, ctx) {
  if (unit.kind === 'step') return unit.step.sp
  const own = ctx.tasks.get(unit.id)?.sp
  if (own > 0) return own
  const count = ctx.builds.get(unit.step.id).length || 1
  return Math.round((unit.step.sp / count) * 10) / 10
}

/** The sum of estimates of `estimateStep` (`harness flow gate`'s): unknown when one is unknown. */
export function sumEstimates(estimates) {
  const unknown = estimates.find((estimate) => !estimate.known)
  if (unknown) return unknown
  if (!estimates.length) return { known: true, unit: '%', fiveHour: 0, weekly: 0 }
  const round = (value) => Math.round(value * 10) / 10
  const add = (key) => round(estimates.reduce((sum, estimate) => sum + (estimate[key] ?? 0), 0))
  const unit = estimates[0].unit
  return unit === 'usd'
    ? { known: true, unit, usd: Math.round(estimates.reduce((sum, each) => sum + each.usd, 0) * 100) / 100 }
    : { known: true, unit, fiveHour: add('fiveHour'), weekly: add('weekly') }
}

/**
 * The gate of a wave: the units that can start now, in the order of the map, each with its estimate; the whole sum through `gate` (a function of an estimate
 * to the decision of `gateStep`); and how many of them fit now: the longest run from the first whose sum the gate lets go.
 */
export function waveGate(entries, gate) {
  const whole = gate(sumEstimates(entries.map((entry) => entry.estimate)))
  let fit = 0
  for (let count = entries.length; count > 0; count--)
    if (gate(sumEstimates(entries.slice(0, count).map((entry) => entry.estimate))).decision === 'go') {
      fit = count
      break
    }
  return { whole, fit, sum: sumEstimates(entries.map((entry) => entry.estimate)) }
}

/**
 * What the file of a task or an issue says that the waves read: the ids of its `**Needs:**` field, its `**Size:**` in SP, and the areas that its
 * backticked paths name (an app or a package, the migration chain, a file of the specification, the deployment).
 */
export function readTaskFile(text) {
  const field = (label) => text.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^·\\n]*)`))?.[1]?.trim() ?? ''
  const needs = [...field('Needs').matchAll(/\b(I-\d+|\d+\.\d+[a-z]?)\b/g)].map((match) => match[1])
  const sp = Number(field('Size').match(/^(\d+(?:\.\d+)?)\s*SP/)?.[1] ?? NaN)
  const areas = new Set()
  for (const [, path] of text.matchAll(/`([a-z][\w.-]*\/[\w./*-]+)`/g)) {
    const area = areaOfPath(path)
    if (area) areas.add(area)
  }
  return { needs: [...new Set(needs)], sp: Number.isFinite(sp) ? sp : null, areas: [...areas] }
}

// The folders of an app's or a package's source that only layer it: the feature is the folder under them
const LAYERS = Object.freeze([
  'app',
  'components',
  'lib',
  'application',
  'domain',
  'infrastructure',
  'interfaces',
  'http'
])
// The folders that hold tests: they follow their feature and are never an area of their own
const TEST_FOLDERS = Object.freeze(['test', 'tests', 'e2e', '__tests__'])
// A route folder of the web app's router (`[locale]`, `(admin)`) names no feature
const isRouteWrapper = (segment) => /^[[(].*[\])]$/.test(segment)

/**
 * The area of a path of the repository, or null. A feature is the first folder under an app's or a package's source, past the folders that only layer it
 * (`apps/web/src/components/landing` → `web: landing`, `packages/modules/src/writing/domain/x.ts` → `modules: writing`); a file straight in the source is the
 * app or package alone (`api`). The files that the procedure `run-flow-waves` leaves to Git are never an area: the message files, the generated API client, the
 * migration chain, `REQUIRED_MIGRATION`, and the plan's generated pages. A specification file, `deploy` and the project's tools (`tooling: <tool>`) are areas too.
 */
export function areaOfPath(path) {
  if (/(^|\/)migrations(\/|$)/.test(path) || /(^|\/)schema-version\.ts$/.test(path)) return null
  if (/(^|\/)messages\/[\w.-]+\.json$/.test(path) || /\.gen\.[\w.]+$/.test(path)) return null
  const workspace = path.match(/^(?:apps|packages)\/([\w-]+)\/(.*)$/)
  if (workspace) {
    const [, name, rest] = workspace
    const segments = rest.split('/')
    if (TEST_FOLDERS.includes(segments[0])) return null
    // a last segment with an extension is a file, else the path names a folder
    const folders = /\.\w+$/.test(segments.at(-1)) ? segments.slice(0, -1) : segments
    const inSource = folders[0] === 'src' ? folders.slice(1) : folders
    const feature = inSource.find((folder) => !LAYERS.includes(folder) && !isRouteWrapper(folder))
    if (feature) return `${name}: ${feature}`
    const layer = inSource.find((folder) => !isRouteWrapper(folder))
    if (layer) return `${name}: ${layer}`
    return folders[0] === 'src' ? name : null
  }
  if (/^docs\/product\/[\w./-]+\.md$/.test(path)) return path
  if (/^deploy\//.test(path)) return 'deploy'
  const tool = path.match(/^tools\/([\w-]+)\//)
  if (tool) return `tooling: ${tool[1]}`
  if (/^\.github\//.test(path)) return 'tooling: ci'
  return null
}
