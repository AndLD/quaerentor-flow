import { Module } from '@nestjs/common'
import { IncidentsModule } from './incidents.module.js'
import { SupportReportsModule } from './reports.module.js'

/** The module `support` (record 0010): the users' reports and the incidents, each half a module of its own, which the API serves together. */
@Module({ imports: [SupportReportsModule, IncidentsModule], exports: [SupportReportsModule, IncidentsModule] })
export class SupportModule {}
