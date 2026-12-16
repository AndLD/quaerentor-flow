import assert from 'node:assert/strict'
import { test } from 'node:test'
import { RetryStopped, retryUntilCapacity, surprises } from './retry-capacity.mjs'

const VM = 'oci_core_instance.host["service"]'
const change = (address, actions, after = {}) => ({ address, mode: 'managed', change: { actions, after } })
const vm = change(VM, ['create'], { shape: 'VM.Standard.A1.Flex' })
const address = change('oci_core_public_ip.edge', ['create'])
const onlyTheVm = { resource_changes: [vm, address, change('oci_core_vcn.service', ['no-op'])] }
const done = { status: 0, stdout: '', stderr: '' }
const full = { status: 1, stdout: '', stderr: 'Error: 500-InternalError, Out of host capacity.' }

/** A tool whose plans and applies answer in turn, and what it was asked. */
function tool({ plan = onlyTheVm, applies }) {
  const asked = []
  const run = (args) => {
    asked.push(args)
    if (args[0] === 'show') return { ...done, stdout: JSON.stringify(plan) }
    return args[0] === 'apply' ? applies.shift() : done
  }
  return { run, asked }
}

const retry = (run, waits = [], stopping = new AbortController()) =>
  retryUntilCapacity({
    run: async (args) => run(args),
    wait: async () => waits.push('wait'),
    log: () => {},
    varFile: 'production.tfvars',
    stop: stopping.signal
  })

test('asks again, with a new plan each time, until there is capacity', async () => {
  const { run, asked } = tool({ applies: [full, full, done] })
  const waits = []
  assert.equal(await retry(run, waits), 3)
  assert.equal(waits.length, 2)
  assert.deepEqual(
    asked.map(([command]) => command),
    ['plan', 'show', 'apply', 'plan', 'show', 'apply', 'plan', 'show', 'apply']
  )
  assert.ok(asked[0].includes('-var-file=production.tfvars'))
  assert.equal(asked[2].at(-1), asked[0].at(-1), 'it applies the plan it has read')
})

test('applies nothing when the plan is not the free VM alone', async () => {
  const plans = {
    change: [vm, address, change('oci_core_security_list.subnet["edge"]', ['update'])],
    replacement: [change(VM, ['delete', 'create'], { shape: 'VM.Standard.A1.Flex' })],
    'other shape': [change(VM, ['create'], { shape: 'VM.Standard.E4.Flex' })],
    nothing: [change(VM, ['no-op'])],
    'another change of the address': [
      vm,
      {
        ...address,
        change: { actions: ['update'], before: { lifetime: 'RESERVED' }, after: { lifetime: 'EPHEMERAL' } }
      }
    ],
    'a new address in place of the old': [vm, change('oci_core_public_ip.edge', ['delete', 'create'])]
  }
  for (const [name, resource_changes] of Object.entries(plans)) {
    const { run, asked } = tool({ plan: { resource_changes }, applies: [] })
    await assert.rejects(retry(run), RetryStopped, name)
    assert.ok(!asked.some(([command]) => command === 'apply'), name)
  }
})

test('stops at any other error of the apply or the plan', async () => {
  const refused = { status: 1, stdout: '', stderr: 'Error: 401-NotAuthenticated' }
  const { run, asked } = tool({ applies: [refused] })
  await assert.rejects(retry(run), /401-NotAuthenticated/)
  assert.equal(asked.length, 3)
  await assert.rejects(
    retry(() => refused),
    /plan failed/
  )
})

test('moves the address that exists already to the new VM', () => {
  const kept = { lifetime: 'RESERVED', ip_address: '192.0.2.1' }
  const moved = { actions: ['update'], before: { ...kept, private_ip_id: 'old' }, after: kept }
  assert.deepEqual(surprises({ resource_changes: [vm, { ...address, change: moved }] }), [])
})

test('a stop ends it between two calls: no apply is begun, and one that ends well counts', async () => {
  const early = new AbortController()
  const first = tool({ applies: [] })
  const stopInPlan = (args) => {
    if (args[0] === 'plan') early.abort()
    return first.run(args)
  }
  await assert.rejects(retry(stopInPlan, [], early), /stopped by you/)
  assert.deepEqual(
    first.asked.map(([command]) => command),
    ['plan']
  )
  const late = new AbortController()
  const second = tool({ applies: [done] })
  const stopInApply = (args) => {
    if (args[0] === 'apply') late.abort()
    return second.run(args)
  }
  assert.equal(await retry(stopInApply, [], late), 1)
})

test('reads of data are no surprise', () => {
  const read = { address: 'data.oci_core_private_ips.edge', mode: 'data', change: { actions: ['read'] } }
  assert.deepEqual(surprises({ resource_changes: [vm, address, read] }), [])
})
