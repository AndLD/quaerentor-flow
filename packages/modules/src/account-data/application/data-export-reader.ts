import type { DataExport } from '@quaerentor/contracts'

/** Reads everything of a user that the export holds, as of one moment of the store. */
export interface DataExportReader {
  read(userId: string, at: Date): Promise<DataExport>
}
