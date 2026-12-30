import { Module } from '@nestjs/common'
import type { Clock } from '@quaerentor/kernel'
import { AccountsModule } from '../accounts/index.js'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import { PlansModule, USER_LIMITS, type UserLimits } from '../plans/index.js'
import {
  saveDefaultSchedule,
  saveNewBotSearch,
  savePlanLimits,
  storedNewBotSearch,
  storedSchedule
} from '../service-defaults/index.js'
import { DEFAULTS_OF_ADMIN, DefaultsOfAdmin } from './application/defaults-admin.js'
import { DefaultsController } from './interfaces/defaults.controller.js'

/** The defaults of the service in the admin area (task 13.14): the schedule of a new bot, the search services it starts with, and the limits of the plans. */
@Module({
  imports: [AccountsModule, PlansModule],
  controllers: [DefaultsController],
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
    }
  ]
})
export class AdminDefaultsModule {}
