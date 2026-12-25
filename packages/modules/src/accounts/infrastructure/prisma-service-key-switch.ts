import type { Database } from '../../database/index.js'
import type { ServiceKeySwitch } from '../application/service-key-switch.js'

export class PrismaServiceKeySwitch implements ServiceKeySwitch {
  constructor(private readonly database: Database) {}

  async isOn(userId: string): Promise<boolean> {
    return (await this.database.serviceKeyUser.count({ where: { userId } })) > 0
  }
}
