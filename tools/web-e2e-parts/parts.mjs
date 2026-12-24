// What CI needs to know of the parts of the web's end-to-end specs (I-192, apps/web/e2e/parts.json), apart from the running of Playwright:
// the tests of a listing, the comparison of the parts with the whole, the specs that parts.json names, and the jobs that `verify` waits for.

/** The tests of the JSON listing of Playwright (`playwright test --list --reporter=json`), each as `project › file › title`. */
export function testsOf(listing) {
  const found = []
  const walk = (suite, titles) => {
    const path = suite.title === suite.file ? titles : [...titles, suite.title]
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) found.push([test.projectName, spec.file, ...path, spec.title].join(' › '))
    }
    for (const child of suite.suites ?? []) walk(child, path)
  }
  for (const suite of listing.suites ?? []) walk(suite, [])
  return found
}

/** Counts of each test, by name. */
function counted(tests) {
  const counts = new Map()
  for (const test of tests) counts.set(test, (counts.get(test) ?? 0) + 1)
  return counts
}

/**
 * The tests of the whole listing that the parts together left out, run twice or did not know; each as `name` or `name (n times)`.
 * `parts` is a list of lists of tests.
 */
export function problemsOfParts(whole, parts) {
  const want = counted(whole)
  const got = counted(parts.flat())
  const problems = []
  for (const [test, times] of want) {
    const ran = got.get(test) ?? 0
    if (ran === 0) problems.push(`left out of every part: ${test}`)
    else if (ran !== times)
      problems.push(`run ${String(ran)} times in the parts, ${String(times)} in the whole: ${test}`)
  }
  for (const test of got.keys()) if (!want.has(test)) problems.push(`in a part and not in the whole: ${test}`)
  return problems
}

/** The parts that list a spec that is not there, or that list one spec twice; `specs` is the set of the spec files of the folder. */
export function problemsOfNames(partsFile, specs) {
  const problems = []
  const seen = new Map()
  for (const [part, names] of Object.entries(partsFile.specs)) {
    if (!partsFile.parts.includes(part))
      problems.push(`parts.json lists specs for "${part}", which is not one of its parts`)
    for (const name of names) {
      if (!specs.has(name)) problems.push(`${part} lists ${name}, which is no spec of the folder`)
      if (seen.has(name)) problems.push(`${name} is listed in ${seen.get(name)} and in ${part}`)
      seen.set(name, part)
    }
  }
  const last = partsFile.parts.filter((part) => part !== 'alone').at(-1)
  if ((partsFile.specs[last] ?? []).length > 0)
    problems.push(`${last} takes the specs that no other part lists, so it lists none`)
  if (partsFile.parts.length < 2 || partsFile.parts.at(-1) !== 'alone')
    problems.push('the last part of parts.json is `alone`, after an ordinary part')
  return problems
}

/** The ids of the jobs of a workflow file, and what its job `verify` needs, read as the file is written (no YAML library is at hand). */
export function jobsOf(workflow) {
  const body = workflow.slice(workflow.search(/^jobs:\s*$/m))
  const ids = [...body.matchAll(/^ {2}([A-Za-z_][A-Za-z0-9_-]*):\s*$/gm)].map((match) => match[1])
  const needs = /^ {2}verify:[\s\S]*?^ {4}needs:\s*\[([^\]]*)\]/m.exec(body)
  return {
    ids,
    verifyNeeds:
      needs === null
        ? null
        : needs[1]
            .split(',')
            .map((id) => id.trim())
            .filter((id) => id !== '')
  }
}

/** The jobs that are a required check of their own, which `verify` does not wait for. */
const REQUIRED_BY_THEMSELVES = ['pr-title']

/** What would let a job of the workflow pass unseen: a job that `verify` does not wait for, and is not a required check of its own. */
export function problemsOfWorkflow(workflow) {
  const { ids, verifyNeeds } = jobsOf(workflow)
  if (verifyNeeds === null) return ['the job `verify` has no `needs` list']
  const problems = []
  for (const id of ids)
    if (id !== 'verify' && !REQUIRED_BY_THEMSELVES.includes(id) && !verifyNeeds.includes(id))
      problems.push(`the job ${id} is not in the needs of verify`)
  for (const id of verifyNeeds) if (!ids.includes(id)) problems.push(`verify needs ${id}, which is no job`)
  return problems
}
