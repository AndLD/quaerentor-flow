import { AccountDataModule } from '../../src/account-data/index.js'
import { AccountsModule } from '../../src/accounts/index.js'
import { AccessModule } from '../../src/access/index.js'
import { BotsModule } from '../../src/bots/index.js'
import { RunsModule } from '../../src/runs/index.js'
import { SearchModule } from '../../src/search/index.js'
import { WritingModule } from '../../src/writing/index.js'
import { PublishingModule } from '../../src/publishing/index.js'
import { LibraryModule } from '../../src/library/index.js'
import { PlansModule } from '../../src/plans/index.js'
import { NotificationsModule } from '../../src/notifications/index.js'
import { SiteModule } from '../../src/site/index.js'
import { OperationsModule } from '../../src/operations/index.js'
import { ServiceBotModule } from '../../src/service-bot/index.js'
import { RunKeysModule } from '../../src/service-keys/index.js'
import { SupportModule } from '../../src/support/index.js'

describe('the modules', () => {
  it('each export their Nest module from their public entry', () => {
    const exported = [
      AccountsModule,
      AccountDataModule,
      AccessModule,
      BotsModule,
      RunsModule,
      SearchModule,
      WritingModule,
      PublishingModule,
      LibraryModule,
      PlansModule,
      NotificationsModule,
      SiteModule,
      OperationsModule,
      RunKeysModule,
      ServiceBotModule,
      SupportModule
    ]

    expect(exported.map((module) => module.name)).toEqual([
      'AccountsModule',
      'AccountDataModule',
      'AccessModule',
      'BotsModule',
      'RunsModule',
      'SearchModule',
      'WritingModule',
      'PublishingModule',
      'LibraryModule',
      'PlansModule',
      'NotificationsModule',
      'SiteModule',
      'OperationsModule',
      'RunKeysModule',
      'ServiceBotModule',
      'SupportModule'
    ])
  })
})
