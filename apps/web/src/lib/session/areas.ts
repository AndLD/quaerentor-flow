/** The paths, without their language, of the areas that need a signed-in person. */
export const AREA_PATH = { Cabinet: '/app', Admin: '/admin' } as const

export type AreaPath = (typeof AREA_PATH)[keyof typeof AREA_PATH]
