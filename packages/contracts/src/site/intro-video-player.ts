import { z } from 'zod'

// The shape of the intro video's player (I-230, I-235): an admin chooses it for each language, on a computer and a tablet and on a phone apart; the
// choice that an admin did not make is worked out, here, by the one function that the landing page and the admin's screen share, so that what the
// screen says is what the page has. Only what an admin chose is kept.

/** The three shapes of a player: horizontal (16:9), vertical (9:16) and square (1:1). */
export const PLAYER_SHAPE = { Wide: 'wide', Tall: 'tall', Square: 'square' } as const

export type PlayerShape = (typeof PLAYER_SHAPE)[keyof typeof PLAYER_SHAPE]

export const playerShapeSchema = z.enum(PLAYER_SHAPE)

/** The width over the height of each shape. */
export const PLAYER_RATIO: Readonly<Record<PlayerShape, number>> = {
  [PLAYER_SHAPE.Wide]: 16 / 9,
  [PLAYER_SHAPE.Tall]: 9 / 16,
  [PLAYER_SHAPE.Square]: 1
}

/** The size of a video in pixels, as far as the choice needs it. */
export interface PlayerVideoShape {
  readonly width: number
  readonly height: number
}

/** On a computer and a tablet the player is horizontal, whatever the video is. */
export const COMPUTER_PLAYER_BEFOREHAND: PlayerShape = PLAYER_SHAPE.Wide

/**
 * The player on a phone that is chosen beforehand: the one of the three that is nearest to the video's shape, measured as the ratio of the two ratios
 * (so 4:5 is as near 1:1 as 5:4 is). A video as near to two as to the other is given the one that is not square, which keeps the video whole on its
 * black; a video whose shape is not known is horizontal. Whole numbers decide it, so that no rounding does: the middle of 1:1 and 16:9 is 4:3, and the
 * middle of 9:16 and 1:1 is 3:4.
 */
export function phonePlayerBeforehand(shape: PlayerVideoShape | null): PlayerShape {
  if (shape === null) return PLAYER_SHAPE.Wide
  const { width, height } = shape
  // Narrower than 4:3 and wider than 3:4: nearer to the square
  if (3 * width < 4 * height && 4 * width > 3 * height) return PLAYER_SHAPE.Square
  return width >= height ? PLAYER_SHAPE.Wide : PLAYER_SHAPE.Tall
}

/** The two kinds of screen that have a player of their own: a computer and a tablet (the page from the breakpoint `sm` on), and a phone. */
export const INTRO_DEVICE = { Computer: 'computer', Phone: 'phone' } as const

export type IntroDevice = (typeof INTRO_DEVICE)[keyof typeof INTRO_DEVICE]

export const introDeviceSchema = z.enum(INTRO_DEVICE)

/**
 * The player of a language on a device (I-235): the one that an admin chose for that place, else the one chosen beforehand from the video that the place
 * shows. One function for the landing page and the admin's screen, so that what the screen says is what the page has.
 */
export function playerOf(device: IntroDevice, chosen: PlayerShape | null, shape: PlayerVideoShape | null): PlayerShape {
  if (chosen !== null) return chosen
  return device === INTRO_DEVICE.Computer ? COMPUTER_PLAYER_BEFOREHAND : phonePlayerBeforehand(shape)
}
