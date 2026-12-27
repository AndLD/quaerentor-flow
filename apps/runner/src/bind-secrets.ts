import type { Logger, SecretCipher } from '@quaerentor/kernel'
import type { Database } from '@quaerentor/modules/database'
import { createBotSecrets } from '@quaerentor/modules/bots'

/** How many secrets a pass moves. */
const BATCH = 200

/** What the move of the stored secrets did in all: those it moved, and those it could not open. */
export interface BindResult {
  readonly moved: number
  readonly failed: number
}

/**
 * Binds the secrets of the bots' data requests that were kept before task 22.2 to the origins of the requests that use them, or, with `back`, gives them the form
 * that 0.2.10 reads. Only a runner opens a record, so it runs when a runner starts and by the command `bind-request-secrets`; it needs nothing of the owner, and
 * a second run finds nothing to move.
 */
export async function moveStoredSecrets(
  database: Database,
  cipher: SecretCipher,
  log: Logger,
  back = false
): Promise<BindResult> {
  const secrets = createBotSecrets(database, cipher)
  let moved = 0
  let pass: { moved: number; failed: number }
  do {
    pass = await (back ? secrets.unbindStored(BATCH) : secrets.bindStored(BATCH))
    moved += pass.moved
  } while (pass.moved > 0)
  // What the last pass could not open stays, and is counted once
  const { failed } = pass
  if (moved > 0 || failed > 0) log.info({ moved, failed, back }, 'the secrets of the data requests were moved')
  return { moved, failed }
}
