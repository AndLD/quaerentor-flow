import { PICTURE_ACCESS, type PictureAccess } from '../../bot-images/index.js'

/** The token of `PictureReaders` among the providers. */
export const PICTURE_READERS = Symbol('PictureReaders')

/** Who asks for a picture, as far as the rule of who may read it cares (I-194). */
export interface ImageViewer {
  /** The signed-in user, active and not being deleted; none for a visitor. */
  readonly userId: string | null
  /** The user holds a permission that lets them see the bots library's page of the admin area, with the pictures of the bots that wait for a review. */
  readonly reviewsLibrary: boolean
}

/** The visitor: no sign-in, no permission. */
export const VISITOR: ImageViewer = { userId: null, reviewsLibrary: false }

/** What the store knows of who may read a picture. */
export interface PictureStore {
  /**
   * Whether everyone may read the picture: a public snapshot of a bot that the one rule of the bots library shows (`publicBotWhere`) shows its key.
   * A picture that was uploaded and not published, or whose bot is not public for any reason, is not open.
   */
  isOpen(key: string): Promise<boolean>
  /**
   * Whether this viewer may read the picture though it is not open: its owner (a bot of theirs shows it in its profile or in a snapshot, public or
   * waiting), and an admin who sees the library's page (a public or waiting snapshot of any bot shows it). A visitor reads nothing here.
   */
  isReadBy(key: string, viewer: ImageViewer): Promise<boolean>
}

/**
 * Who may read the pictures of the bots (I-194): everyone while the bot is in the bots library, otherwise its owner and the admins of the library.
 * The viewer is looked for only when the picture is not open, since most requests are for open pictures.
 */
export class PictureReaders {
  constructor(private readonly store: PictureStore) {}

  async accessOf(key: string, viewer: () => Promise<ImageViewer>): Promise<PictureAccess | null> {
    if (await this.store.isOpen(key)) return PICTURE_ACCESS.Everyone
    return (await this.store.isReadBy(key, await viewer())) ? PICTURE_ACCESS.Some : null
  }
}
