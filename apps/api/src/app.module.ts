import { type DynamicModule, Module } from '@nestjs/common'
import { AccountDataModule } from '@quaerentor/modules/account-data'
import {
  AccountsModule,
  FILE_STORAGE,
  IDENTITY,
  LEGAL_OPERATOR,
  SUPPORT_ADDRESS,
  SIGN_UP_LIMIT_SETTINGS
} from '@quaerentor/modules/accounts'
import { AccessModule } from '@quaerentor/modules/access'
import { ADDRESS_LIMIT, PROXY_TRUST } from '@quaerentor/modules/http'
import { AdminDataRequestsModule } from '@quaerentor/modules/admin-data-requests'
import { AdminFetchingServersModule } from '@quaerentor/modules/admin-fetching-servers'
import { AdminOutsideSourcesModule } from '@quaerentor/modules/admin-outside-sources'
import { AdminSignUpModule } from '@quaerentor/modules/admin-signup'
import { AdminBotsModule } from '@quaerentor/modules/admin-bots'
import { AdminDashboardModule } from '@quaerentor/modules/admin-dashboard'
import { AdminDefaultsModule } from '@quaerentor/modules/admin-defaults'
import { BILLING_SETTINGS, BillingModule, PAYMENT_GATEWAY, TEST_PAYMENT_GATEWAY } from '@quaerentor/modules/billing'
import { AdminLegalModule } from '@quaerentor/modules/admin-legal'
import { AdminOperationsModule } from '@quaerentor/modules/admin-operations'
import { AdminUsersModule } from '@quaerentor/modules/admin-users'
import { UserTagsModule } from '@quaerentor/modules/user-tags'
import { BotInvitationsModule } from '@quaerentor/modules/bot-invitations'
import { BotsModule } from '@quaerentor/modules/bots'
import { BotsLibraryModule } from '@quaerentor/modules/bots-library'
import { FixedItemEditorModule } from '@quaerentor/modules/writing'
import { RunsModule } from '@quaerentor/modules/runs'
import { PublishingModule } from '@quaerentor/modules/publishing'
import { LibraryModule } from '@quaerentor/modules/library'
import { PlansModule } from '@quaerentor/modules/plans'
import {
  ALARM_CHANNEL,
  EMAIL_EVENTS_SECRET,
  EMAIL_EVENTS_TOPIC,
  EMAIL_SENDER,
  EMAIL_SITE_URL,
  NotificationsModule
} from '@quaerentor/modules/notifications'
import { SiteModule } from '@quaerentor/modules/site'
import { OperationsModule } from '@quaerentor/modules/operations'
import {
  API_KEY_CHECK,
  CLOCK,
  LOGGER,
  DATABASE,
  JOB_QUEUE,
  QueueAtShutdown,
  REDIS_URL,
  RESOURCE_SAMPLES,
  RUN_SETTINGS,
  SECRET_ENCRYPTER,
  SERVICE_BOT_NAME,
  TELEGRAM_API_URL
} from '@quaerentor/modules/nest'
import { ReadersModule } from '@quaerentor/modules/readers'
import { ServiceBotModule } from '@quaerentor/modules/service-bot'
import { TelegramBotsModule } from '@quaerentor/modules/telegram-bots'
import { BotIdeasModule } from '@quaerentor/modules/bot-ideas'
import { TestModeModule } from '@quaerentor/modules/test-mode'
import { incidentReporterProvider, SupportModule } from '@quaerentor/modules/support'
import { HealthController } from './health/health.controller.js'
import { OpenApiController } from './http/openapi.controller.js'
import { READINESS } from './readiness.js'
import type { ApiServices } from './services.js'

/** The API's composition: every module whose HTTP controllers, gateway or schedules it serves (record 0002); the stages are the runner's. */
@Module({
  imports: [
    AccountsModule,
    AccountDataModule,
    AccessModule,
    AdminDataRequestsModule,
    AdminFetchingServersModule,
    AdminOutsideSourcesModule,
    AdminSignUpModule,
    AdminUsersModule,
    UserTagsModule,
    AdminBotsModule,
    AdminDashboardModule,
    AdminDefaultsModule,
    BillingModule,
    AdminLegalModule,
    AdminOperationsModule,
    BotsModule,
    BotInvitationsModule,
    BotsLibraryModule,
    FixedItemEditorModule,
    RunsModule,
    PublishingModule,
    LibraryModule,
    PlansModule,
    NotificationsModule,
    SiteModule,
    OperationsModule,
    ServiceBotModule,
    ReadersModule,
    TelegramBotsModule,
    TestModeModule,
    BotIdeasModule,
    SupportModule
  ],
  controllers: [HealthController, OpenApiController]
})
export class AppModule {
  /** The services of the process, given to every module (record 0002: the API is the composition root). */
  static register(services: ApiServices): DynamicModule {
    const {
      isReady,
      database,
      identity,
      files,
      clock,
      log,
      encrypter,
      telegramApiUrl,
      serviceBotName,
      legalOwner,
      supportAddress,
      signUpLimits,
      proxies,
      addressLimit,
      keyCheck,
      queue,
      redisUrl,
      samples,
      runSettings,
      alarms,
      emails,
      siteUrl,
      emailEventsSecret,
      emailEventsTopic,
      gateways
    } = services
    const providers = [
      { provide: READINESS, useValue: isReady },
      { provide: DATABASE, useValue: database },
      { provide: IDENTITY, useValue: identity },
      { provide: FILE_STORAGE, useValue: files },
      { provide: CLOCK, useValue: clock },
      { provide: LOGGER, useValue: log },
      { provide: SECRET_ENCRYPTER, useValue: encrypter },
      { provide: TELEGRAM_API_URL, useValue: telegramApiUrl },
      { provide: SERVICE_BOT_NAME, useValue: serviceBotName },
      { provide: LEGAL_OPERATOR, useValue: legalOwner },
      { provide: SUPPORT_ADDRESS, useValue: supportAddress },
      { provide: SIGN_UP_LIMIT_SETTINGS, useValue: signUpLimits },
      { provide: PROXY_TRUST, useValue: proxies },
      { provide: ADDRESS_LIMIT, useValue: addressLimit },
      { provide: API_KEY_CHECK, useValue: keyCheck },
      { provide: JOB_QUEUE, useValue: queue },
      { provide: REDIS_URL, useValue: redisUrl },
      { provide: RESOURCE_SAMPLES, useValue: samples },
      { provide: RUN_SETTINGS, useValue: runSettings },
      { provide: ALARM_CHANNEL, useValue: alarms },
      { provide: EMAIL_SENDER, useValue: emails },
      { provide: EMAIL_SITE_URL, useValue: siteUrl },
      { provide: EMAIL_EVENTS_SECRET, useValue: emailEventsSecret },
      { provide: EMAIL_EVENTS_TOPIC, useValue: emailEventsTopic },
      { provide: PAYMENT_GATEWAY, useValue: gateways.live },
      { provide: TEST_PAYMENT_GATEWAY, useValue: gateways.test },
      // The reporter of incidents (task 18.3), which also tells of the dead letters of this process's queue
      incidentReporterProvider,
      // The buyer comes back to the plans page, which says that the plan follows once the gateway tells the payment; an admin to the page of test payments
      {
        provide: BILLING_SETTINGS,
        useValue: {
          returnUrl: `${siteUrl}/plans?checkout=done`,
          testReturnUrl: `${siteUrl}/admin/test-payments?checkout=done`
        }
      }
    ]
    return {
      module: AppModule,
      global: true,
      providers: [...providers, QueueAtShutdown],
      exports: providers.map((provider) => provider.provide)
    }
  }
}
