import { Controller, Get, Header, Inject } from '@nestjs/common'
import type { Plans } from '@quaerentor/contracts'
import type { Answer } from '../../nest/index.js'
import { PLAN_CATALOG, type PlanCatalog } from '../application/plan-catalog.js'

/** The plans of the service with their names, limits and prices (the route `listPlans`), open to everyone: the website's plans page shows what holds now. */
@Controller('plans')
export class PublicPlansController {
  constructor(@Inject(PLAN_CATALOG) private readonly catalog: PlanCatalog) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Answer<Plans> {
    return this.catalog.listPublic()
  }
}
