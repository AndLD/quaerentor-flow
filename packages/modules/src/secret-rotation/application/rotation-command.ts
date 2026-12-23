import type { SecretRotation } from './secret-rotation.js'

export const ROTATION_USAGE = 'usage: rotate-secrets run | rotate-secrets check [old-key-id]'

/**
 * The runner's command that moves the stored secrets to the current key pair, and tells when none names an older one: its lines hold ids,
 * store names and counts, never a record or a value. The number is the exit code: 0 when it is done and clear, 1 when not, 2 for a misuse.
 */
export async function rotationCommand(
  args: readonly string[],
  rotation: SecretRotation,
  write: (line: string) => void,
  shouldStop: () => boolean = () => false
): Promise<number> {
  const [command, oldKeyId, ...rest] = args
  if (command === 'run' && oldKeyId === undefined) return runRotation(rotation, write, shouldStop)
  if (command === 'check' && rest.length === 0) return checkRotation(rotation, write, oldKeyId)
  write(ROTATION_USAGE)
  return 2
}

async function runRotation(
  rotation: SecretRotation,
  write: (line: string) => void,
  shouldStop: () => boolean
): Promise<number> {
  const result = await rotation.run(shouldStop)
  for (const [store, moved] of result.moved) write(`${store}: moved ${String(moved)}`)
  for (const [store, reason] of result.failed) write(`${store}: FAILED, ${reason}`)
  if (result.stopped) write(`stopped on request: run it again to move the rest to "${result.keyId}"`)
  else if (result.failed.size > 0)
    write(`not done: what is left stays on its older key pair; run it again once the cause is gone`)
  else write(`done: run "check" to see that no record names an older key pair than "${result.keyId}"`)
  return result.stopped || result.failed.size > 0 ? 1 : 0
}

async function checkRotation(
  rotation: SecretRotation,
  write: (line: string) => void,
  oldKeyId?: string
): Promise<number> {
  const { keyId, counts, named } = await rotation.check(oldKeyId)
  for (const { store, keyId: id, records } of counts) write(`${store}: ${String(records)} on "${id}"`)
  if (named.length === 0) {
    const retired = oldKeyId === undefined ? '' : `; "${oldKeyId}" can be retired`
    write(`clear: no record names a key pair other than the current "${keyId}"${retired}`)
    return 0
  }
  const ids = [...new Set(named.map((count) => `"${count.keyId}"`))].join(', ')
  const records = named.reduce((sum, { records }) => sum + records, 0)
  write(`not clear: ${String(records)} records name ${ids}, not the current "${keyId}"; keep their private keys`)
  return 1
}
