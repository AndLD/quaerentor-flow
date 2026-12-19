import type { Clock } from '@quaerentor/kernel'
import type { BotCopies } from '../../bots/index.js'
import type { LibraryRepository } from './library-repository.js'

/** What a copy of a bot takes of the library: its original's set of entries (I-60). */
export class LibraryCopies implements BotCopies {
  constructor(
    private readonly repository: LibraryRepository,
    private readonly clock: Clock
  ) {}

  copy(fromBotId: string, toBotId: string): Promise<void> {
    return this.repository.copyUses(fromBotId, toBotId, this.clock.now())
  }
}
