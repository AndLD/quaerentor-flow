import { dataExportSchema } from '@quaerentor/contracts'
import type { Clock } from '@quaerentor/kernel'
import { exportDayOf } from '../domain/erasure-time.js'
import type { DataExportReader } from './data-export-reader.js'

/** The token of `DataExports` among the providers. */
export const DATA_EXPORTS = Symbol('DataExports')

/** The file of a user's data: its name and its text. */
export interface ExportFile {
  readonly name: string
  readonly text: string
}

/**
 * The export of a user's data (task 12.18), made when it is asked for and kept nowhere. The file goes through the schema of the contract,
 * which holds only the fields it names: a column the reader should not have read never reaches the file.
 */
export class DataExports {
  constructor(
    private readonly reader: DataExportReader,
    private readonly clock: Clock
  ) {}

  async make(userId: string): Promise<ExportFile> {
    const at = this.clock.now()
    const data = dataExportSchema.parse(await this.reader.read(userId, at))
    return { name: `quaerentor-data-${exportDayOf(at)}.json`, text: JSON.stringify(data, null, 2) }
  }
}
