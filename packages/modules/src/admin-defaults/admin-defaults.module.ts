import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { PlansModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import {
  saveDefaultSchedule,
  readStarterSets,
  saveNewBotSearch,
  savePlanLimits,
  saveStarterOrder,
  saveStarterSource,
  searchStarterSources,
  storedNewBotSearch,
  storedSchedule
} from '../service-defaults/index.js'
import { DEFAULTS_OF_ADMIN, DefaultsOfAdmin } from './application/defaults-admin.js'
import { STARTER_SETS_OF_ADMIN, StarterSetsOfAdmin } from './application/starter-sets-admin.js'
import { DefaultsController } from './interfaces/defaults.controller.js'
import { StarterSetsController } from './interfaces/starter-sets.controller.js'

/** The defaults of the service in the admin area (task 13.14): the schedule of a new bot, the search services it starts with, the starter sets of sources, and the limits of the plans. */
@Module({
  imports: [AccountsModule, PlansModule],
  controllers: [DefaultsController, StarterSetsController],
  providers: [
    {
      provide: DEFAULTS_OF_ADMIN,
      useFactory: (database: Database, limits: UserLimits, clock: Clock) =>
        new DefaultsOfAdmin(
          {
            schedule: storedSchedule(database),
            saveSchedule: (schedule, at) => saveDefaultSchedule(database, schedule, at),
            newBotSearch: storedNewBotSearch(database),
            saveNewBotSearch: (search, at) => saveNewBotSearch(database, search, at),
            savePlanLimits: (plan, limits, at) => savePlanLimits(database, plan, limits, at)
          },
          limits,
          clock
        ),
      inject: [DATABASE, USER_LIMITS, CLOCK]
    },
    {
      provide: STARTER_SETS_OF_ADMIN,
      useFactory: (database: Database, clock: Clock) =>
        new StarterSetsOfAdmin(
          {
            read: () => readStarterSets(database),
            search: (search) => searchStarterSources(database, search),
            saveOrder: (language, order) => saveStarterOrder(database, language, order),
            saveSource: (entryId, languages, at) => saveStarterSource(database, entryId, languages, at)
          },
          clock
        ),
      inject: [DATABASE, CLOCK]
    }
  ]
})
export class AdminDefaultsModule {}
