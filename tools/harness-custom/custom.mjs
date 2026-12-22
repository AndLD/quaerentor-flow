// The project's own harness settings (I-158): `harness-custom.json` at the root, for what the framework's profile file does not define yet
// (AndLD/harness-framework#279). The project's tools read it through this one helper; a setting that the framework adopts moves to the profile and leaves it.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const CUSTOM_FILE = 'harness-custom.json'
export const WAVES_MODES = Object.freeze(['on', 'off'])

/** The value of every setting while the file is missing, or does not say. */
export const DEFAULTS = Object.freeze({ waves: Object.freeze({ default: 'off', rowLimit: 6 }) })

const WAVES_KEYS = Object.keys(DEFAULTS.waves)
const TOP_KEYS = ['about', ...Object.keys(DEFAULTS)]
const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The settings in `text`: `{ custom, problems }`; `custom` is null when a value is refused. A setting the text leaves out has its default; a key or a value
 * the file should not have is a problem, so that a mistyped setting never reads as the default.
 */
export function parseCustom(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { custom: null, problems: [`${CUSTOM_FILE} is not JSON: ${error.message}`] }
  }
  if (!isPlainObject(data)) return { custom: null, problems: [`${CUSTOM_FILE} is not an object`] }
  const problems = []
  const extra = Object.keys(data).filter((key) => !TOP_KEYS.includes(key))
  if (extra.length)
    problems.push(`${CUSTOM_FILE} has keys it does not know: ${extra.join(', ')} (it holds ${TOP_KEYS.join(', ')})`)
  if (data.about !== undefined && typeof data.about !== 'string') problems.push('"about" is not a text')
  const waves = data.waves ?? {}
  if (!isPlainObject(waves)) problems.push('"waves" is not an object')
  else {
    const unknown = Object.keys(waves).filter((key) => !WAVES_KEYS.includes(key))
    if (unknown.length)
      problems.push(`"waves" has keys it does not know: ${unknown.join(', ')} (it holds ${WAVES_KEYS.join(', ')})`)
    if (waves.default !== undefined && !WAVES_MODES.includes(waves.default))
      problems.push(`"waves.default" is ${JSON.stringify(waves.default)}, not "on" or "off"`)
    if (waves.rowLimit !== undefined && !(Number.isInteger(waves.rowLimit) && waves.rowLimit >= 1))
      problems.push(`"waves.rowLimit" is ${JSON.stringify(waves.rowLimit)}, not a whole number of 1 or more`)
  }
  if (problems.length) return { custom: null, problems }
  return {
    custom: { ...(data.about === undefined ? {} : { about: data.about }), waves: { ...DEFAULTS.waves, ...waves } },
    problems
  }
}

/** The settings of the project at `root`: the defaults when the file is missing; throws what `parseCustom` refuses. */
export function readCustom(root) {
  const path = join(root, CUSTOM_FILE)
  if (!existsSync(path)) return { waves: { ...DEFAULTS.waves } }
  const { custom, problems } = parseCustom(readFileSync(path, 'utf8'))
  if (!custom) throw new Error(problems.map((problem) => `${path}: ${problem}`).join('\n'))
  return custom
}

/** The settings with the project's default mode of a flow's run set to `mode` (`on` or `off`); nothing else changes. */
export function withWavesDefault(custom, mode) {
  if (!WAVES_MODES.includes(mode)) throw new Error(`The default is "on" or "off", not ${JSON.stringify(mode)}.`)
  return { ...custom, waves: { ...custom.waves, default: mode } }
}
