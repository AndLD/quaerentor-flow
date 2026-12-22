#!/usr/bin/env node
// "Wave maps in step with their flows" (I-158): `flow-waves <n> --check` on every flow whose map is on, as a project check of the documentation checks
// (`checks.project` of the profile file), so that a change of a flow's scope without its map is refused in the push gate and in CI.
// `node tools/flow-waves/maps-in-step.mjs`: prints nothing but a line when every map is in step; on a refusal it names the flow, the unit and the fix, and exits 1.
// To back the step out, remove its command from `checks.project` in harness-profile.json (and its step from the CI's `changes` job).
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFlowsOf } from '../../harness/tools/lib/flows.mjs'
import { loadProfile } from '../../harness/tools/lib/profile.mjs'
import { readRepository } from './cli.mjs'
import { checkMap, mapFileOf, parseMap } from './waves.mjs'

export const STEP_NAME = 'wave maps in step with their flows'

const fixOf = (number) =>
  `fix: put each missing id into a row of the map (state its areas in "areas" if the row has other units), take out what the flow no longer has, then run \`npm run --silent flow-waves -- ${number} --check\`; or run the flow by steps with \`npm run --silent flow-waves -- ${number} --switch off\`.`

/**
 * The flows of `root` whose map is on, each checked by the rule of a row: `{ checked, lines }`, `lines` the refusals (none when every map is in step).
 * A map that is off, and a flow without a map, are not held: that flow runs by steps.
 */
export function checkMapsInStep(root) {
  const profile = loadProfile(root)
  const read = readFlowsOf(root, profile)
  const checked = []
  const lines = []
  for (const flow of read?.flows ?? []) {
    const path = join(root, read.dir, mapFileOf(flow.file))
    if (!existsSync(path)) continue
    const where = relative(root, path)
    const parsed = parseMap(readFileSync(path, 'utf8'), flow.number)
    if (!parsed.map) {
      lines.push(
        `${STEP_NAME}: flow ${flow.number} (${where}) is not a map:`,
        ...parsed.problems.map((problem) => `  - ${problem}`),
        fixOf(flow.number)
      )
      continue
    }
    if (parsed.map.waves !== 'on') continue
    checked.push(flow.number)
    const problems = checkMap(parsed.map, readRepository(root, flow.number).ctx)
    if (problems.length)
      lines.push(
        `${STEP_NAME}: flow ${flow.number} (${where}) is out of step with its scope:`,
        ...problems.map((problem) => `  - ${problem}`),
        fixOf(flow.number)
      )
  }
  return { checked, lines }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const { checked, lines } = checkMapsInStep(process.cwd())
    if (lines.length) {
      process.stderr.write(`${lines.join('\n')}\n`)
      process.exitCode = 1
    } else
      process.stdout.write(`${STEP_NAME}: ${checked.length ? `flow ${checked.join(', ')}` : 'no map is on'}: in step\n`)
  } catch (error) {
    process.stderr.write(`${STEP_NAME}: could not read the flows: ${error.message}\n`)
    process.exitCode = 1
  }
}
