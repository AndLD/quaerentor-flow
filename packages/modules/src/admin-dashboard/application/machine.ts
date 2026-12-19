/** The bytes used of the server's memory and disk, with what there is in all. */
export interface Machine {
  memory(): Promise<{ used: number; limit: number }>
  disk(): Promise<{ used: number; limit: number }>
}
