import { Logger, Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule, FILE_STORAGE, type FileStorage } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { BOT_IMAGES, BotImages } from './application/bot-images.js'
import { PrismaBotImageStore } from './infrastructure/prisma-bot-image-store.js'
import { BotImageFilesController } from './interfaces/bot-image-files.controller.js'

/** The pictures of the bots' public profiles (task 25.2), taken by the bots, which delete them with a bot, and by the bots library. */
@Module({
  imports: [AccountsModule],
  controllers: [BotImageFilesController],
  providers: [
    {
      provide: BOT_IMAGES,
      useFactory: (files: FileStorage, database: Database, clock: Clock): BotImages => {
        const log = new Logger(BotImages.name)
        return new BotImages(files, new PrismaBotImageStore(database), clock, {
          warn: (message) => {
            log.warn(message)
          }
        })
      },
      inject: [FILE_STORAGE, DATABASE, CLOCK]
    }
  ],
  exports: [BOT_IMAGES]
})
export class BotImagesModule {}
