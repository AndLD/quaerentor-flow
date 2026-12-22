/** One reading of the figures that the dashboard charts, in the order of the figures; null where a figure could not be read. */
export interface ResourceSample {
  readonly at: Date
  readonly values: readonly (number | null)[]
}

/** How the samples are kept (task 13.17): as taken for the last hour, and one a minute, the highest, for 30 days. */
export const SAMPLE_RESOLUTION = { Raw: 'raw', Minute: 'minute' } as const
export type SampleResolution = (typeof SAMPLE_RESOLUTION)[keyof typeof SAMPLE_RESOLUTION]

export const RAW_SAMPLES_KEPT_MS = 60 * 60 * 1000
export const MINUTE_SAMPLES_KEPT_MS = 30 * 24 * 60 * 60 * 1000
export const MINUTE_MS = 60 * 1000

/** The start of the minute of a time. */
export const minuteOf = (at: Date): Date => new Date(Math.floor(at.getTime() / MINUTE_MS) * MINUTE_MS)

/**
 * The port of the samples of the service's resources over time, kept outside the service's database so that sampling does not keep it awake
 * (record 0003). An adapter keeps the two resolutions and lets each expire by itself.
 */
export interface ResourceSamples {
  /** Keeps a sample as taken, and folds it into the minute it falls in, whose value of each figure is the highest. */
  record(sample: ResourceSample): Promise<void>
  /** The samples from `since` on, oldest first. */
  read(since: Date, resolution: SampleResolution): Promise<ResourceSample[]>
  close(): Promise<void>
}
