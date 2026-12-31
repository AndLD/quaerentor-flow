/** The service's one switch of the bots' taking of new sources (28.8): on until an admin turns it off. */
export interface OutletSettingsStore {
  botsTakeSources(): Promise<boolean>
  save(botsTakeSources: boolean, at: Date): Promise<void>
}
