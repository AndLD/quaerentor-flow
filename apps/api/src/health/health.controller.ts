import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common'
import { HEALTH_STATUS, type Health } from '@quaerentor/contracts'
import { READINESS } from '../readiness.js'

@Controller()
export class HealthController {
  constructor(@Inject(READINESS) private readonly isReady: () => Promise<boolean>) {}

  @Get('health')
  health(): Health {
    return { status: HEALTH_STATUS.Ok }
  }

  // A union return type: the decorator's metadata of a class would hold a fallback that never runs, an uncovered branch
  @Get('ready')
  ready(): Health | Promise<Health> {
    return this.isReady().then((ready) => {
      if (!ready) throw new ServiceUnavailableException('The API is not ready')
      return { status: HEALTH_STATUS.Ok }
    })
  }
}
