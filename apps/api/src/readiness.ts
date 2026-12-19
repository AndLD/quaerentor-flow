/** Whether the API can serve: asked by its readiness check. It never queries the database, which scales to zero (record 0003). */
export type Readiness = () => Promise<boolean>

export const READINESS = Symbol('readiness')
