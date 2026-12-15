import { type DynamicModule, Module } from '@nestjs/common'
import { AccountsModule, FILE_STORAGE, IDENTITY } from '@news-bot/modules/accounts'
import { AccessModule } from '@news-bot/modules/access'
import { BotsModule } from '@news-bot/modules/bots'
import { RunsModule } from '@news-bot/modules/runs'
import { PublishingModule } from '@news-bot/modules/publishing'
import { LibraryModule } from '@news-bot/modules/library'
import { PlansModule } from '@news-bot/modules/plans'
import { NotificationsModule } from '@news-bot/modules/notifications'
import { SiteModule } from '@news-bot/modules/site'
import { OperationsModule } from '@news-bot/modules/operations'
import { CLOCK, DATABASE, JOB_QUEUE, RUN_SETTINGS, SECRET_ENCRYPTER, TELEGRAM_API_URL } from '@news-bot/modules/nest'
import { HealthController } from './health/health.controller.js'
import { OpenApiController } from './http/openapi.controller.js'
import { READINESS } from './readiness.js'
import type { ApiServices } from './services.js'

/** The API's composition: every module whose HTTP controllers, gateway or schedules it serves (record 0002); the stages are the runner's. */
@Module({
  imports: [
    AccountsModule,
    AccessModule,
    BotsModule,
    RunsModule,
    PublishingModule,
    LibraryModule,
    PlansModule,
    NotificationsModule,
    SiteModule,
    OperationsModule
  ],
  controllers: [HealthController, OpenApiController]
})
export class AppModule {
  /** The services of the process, given to every module (record 0002: the API is the composition root). */
  static register(services: ApiServices): DynamicModule {
    const { isReady, database, identity, files, clock, encrypter, telegramApiUrl, queue, runSettings } = services
    const providers = [
      { provide: READINESS, useValue: isReady },
      { provide: DATABASE, useValue: database },
      { provide: IDENTITY, useValue: identity },
      { provide: FILE_STORAGE, useValue: files },
      { provide: CLOCK, useValue: clock },
      { provide: SECRET_ENCRYPTER, useValue: encrypter },
      { provide: TELEGRAM_API_URL, useValue: telegramApiUrl },
      { provide: JOB_QUEUE, useValue: queue },
      { provide: RUN_SETTINGS, useValue: runSettings }
    ]
    return { module: AppModule, global: true, providers, exports: providers.map((provider) => provider.provide) }
  }
}
