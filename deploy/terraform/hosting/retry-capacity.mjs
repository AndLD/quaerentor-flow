#!/usr/bin/env node
// Asks Oracle for the Ampere VM again and again until the region has room for it (record 0006, T17; guide: docs/operations/hosting.md, section 4).
// The owner starts it after an apply that made everything but the VM. Each time it plans anew and applies only a plan that adds the VM and its
// address and touches nothing else; any other plan, and any other error than "no capacity", stops it.
//
// Usage, from deploy/terraform/hosting after `terraform init`: node retry-capacity.mjs --var-file production.tfvars [--minutes 10] [--tool terraform|tofu]
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const PLAN_FILE = 'retry.tfplan'
const VM = 'oci_core_instance.host["service"]'
const ADDED = new Set([VM, 'oci_core_public_ip.edge'])
const FREE_SHAPE = 'VM.Standard.A1.Flex'
const NO_CAPACITY = /out of (host )?capacity/i
const LEAST_MINUTES = 5

/** Thrown when the retry must not go on; its message says why. */
export class RetryStopped extends Error {}

/** What a plan (`show -json`) would do beyond adding the one free VM and its address; empty when it does only that. */
export function surprises(plan) {
  const changes = (plan.resource_changes ?? []).filter(({ mode, change }) => {
    return mode !== 'data' && change.actions.join() !== 'no-op'
  })
  const vm = changes.find(({ address }) => address === VM)
  return [
    ...changes
      .filter(({ address, change }) => !ADDED.has(address) || change.actions.join() !== 'create')
      .map(({ address, change }) => `${change.actions.join(' and ')} ${address}`),
    ...(vm ? [] : [`no new ${VM}`]),
    ...(vm && vm.change.after?.shape !== FREE_SHAPE ? [`the shape ${vm.change.after?.shape}`] : [])
  ]
}

/** Plans, checks and applies until the VM is made. `run(args)` calls the tool and returns `{ status, stdout, stderr }`; `wait()` passes the pause. */
export async function retryUntilCapacity({ run, wait, log, varFile }) {
  const must = (args) => {
    const { status, stdout, stderr } = run(args)
    if (status !== 0) throw new RetryStopped(`${args[0]} failed: ${(stderr || stdout).trim()}`)
    return stdout
  }
  for (let attempt = 1; ; attempt++) {
    must(['plan', '-input=false', '-no-color', `-var-file=${varFile}`, '-out', PLAN_FILE])
    const found = surprises(JSON.parse(must(['show', '-json', PLAN_FILE])))
    if (found.length > 0) throw new RetryStopped(`the plan is not the VM alone: ${found.join('; ')}`)
    const { status, stdout, stderr } = run(['apply', '-input=false', '-no-color', PLAN_FILE])
    if (status === 0) return attempt
    if (!NO_CAPACITY.test(stderr + stdout)) throw new RetryStopped(`apply failed: ${(stderr || stdout).trim()}`)
    log(`attempt ${attempt}: no capacity yet`)
    await wait()
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      'var-file': { type: 'string' },
      minutes: { type: 'string', default: '10' },
      tool: { type: 'string', default: 'terraform' }
    }
  })
  const minutes = Number(values.minutes)
  if (!values['var-file'] || !(minutes >= LEAST_MINUTES) || !['terraform', 'tofu'].includes(values.tool)) {
    throw new RetryStopped(`give --var-file, --minutes of ${LEAST_MINUTES} or more, and --tool terraform or tofu`)
  }
  const log = (line) => process.stdout.write(`${new Date().toISOString()} ${line}\n`)
  const run = (args) => {
    const { error, status, stdout, stderr } = spawnSync(values.tool, args, { encoding: 'utf8', maxBuffer: 2 ** 26 })
    return error ? { status: 1, stdout: '', stderr: error.message } : { status, stdout, stderr }
  }
  try {
    const attempts = await retryUntilCapacity({
      run,
      log,
      varFile: values['var-file'],
      wait: () => sleep(minutes * 60_000)
    })
    log(`the VM is made, at attempt ${attempts}; read its addresses with: ${values.tool} output`)
  } finally {
    rmSync(PLAN_FILE, { force: true })
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`retry-capacity: ${error.message}\n`)
    process.exitCode = 1
  })
}
