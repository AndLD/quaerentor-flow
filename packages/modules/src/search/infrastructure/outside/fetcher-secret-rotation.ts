import type { SecretCipher } from '@quaerentor/kernel'
import type { Database } from '../../../database/index.js'
import { fetcherSecretPlace } from '../../domain/fetching-servers.js'

/**
 * The rotation of the secrets of the fetching servers (record 0008): moves up to `batch` of those sealed by another key pair to the current one, the same secret
 * sealed anew, so that the fetching server itself notices nothing. The key pair is the third part of the record. Returns the number moved, 0 when none is left.
 */
export function createFetcherSecretRotation(
  database: Database,
  cipher: SecretCipher
): (currentKeyId: string, batch: number) => Promise<number> {
  return async (currentKeyId, batch) => {
    const rows = await database.$queryRaw<{ name: string; sealed: string }[]>`
      select name, sealed_secret as sealed from outside_fetchers
      where split_part(sealed_secret, '.', 3) <> ${currentKeyId}
      order by name limit ${batch}`
    for (const { name, sealed } of rows) {
      const place = fetcherSecretPlace(name)
      const moved = cipher.encrypt(cipher.decrypt(sealed, place), place)
      // A secret that was replaced meanwhile is not overwritten with the old one
      await database.outsideFetcher.updateMany({ where: { name, sealedSecret: sealed }, data: { sealedSecret: moved } })
    }
    return rows.length
  }
}
