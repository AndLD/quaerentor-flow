/** The paths, without their language, of the areas that need a signed-in person. */
export const AREA_PATH = { Cabinet: '/app', Admin: '/admin' } as const

/** The page of a person on the waiting list, without its language (task 12.16). */
export const WAITING_PATH = '/waiting'

export type AreaPath = (typeof AREA_PATH)[keyof typeof AREA_PATH]
