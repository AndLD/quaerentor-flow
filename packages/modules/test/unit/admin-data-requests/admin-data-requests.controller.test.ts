import { BadRequestException, NotFoundException } from '@nestjs/common'
import { PERMISSION } from '@quaerentor/contracts'
import { requiredOf } from '../../../src/access/index.js'
import { AdminDataRequestsModule } from '../../../src/admin-data-requests/admin-data-requests.module.js'
import {
  DATA_REQUESTS_ADMIN,
  DataRequestsAdmin
} from '../../../src/admin-data-requests/application/data-requests-admin.js'
import type {
  BlockedDomainRecord,
  DataRequestsAdminStore
} from '../../../src/admin-data-requests/application/data-requests-admin-store.js'
import { AdminDataRequestsController } from '../../../src/admin-data-requests/interfaces/admin-data-requests.controller.js'

const at = new Date('2026-12-23T10:00:00Z')

class MemoryStore implements DataRequestsAdminStore {
  list: BlockedDomainRecord[] = []
  hosts = (): Promise<{ hosts: never[]; total: number }> => Promise.resolve({ hosts: [], total: 0 })
  blocked = (): Promise<BlockedDomainRecord[]> => Promise.resolve(this.list)
  block(domain: string, when: Date): Promise<void> {
    this.list = [{ domain, blockedAt: when }, ...this.list]
    return Promise.resolve()
  }
  unblock(domain: string): Promise<boolean> {
    const had = this.list.some((known) => known.domain === domain)
    this.list = this.list.filter((known) => known.domain !== domain)
    return Promise.resolve(had)
  }
}

const controllerOf = (): AdminDataRequestsController =>
  new AdminDataRequestsController(new DataRequestsAdmin(new MemoryStore(), { now: () => at }))

describe("the data requests of the users in the admin area, as the API's routes", () => {
  it('builds the service from the database and the clock', () => {
    const providers = Reflect.getMetadata('providers', AdminDataRequestsModule) as {
      provide: unknown
      useFactory?: (...services: unknown[]) => unknown
    }[]
    const provider = providers.find((each) => each.provide === DATA_REQUESTS_ADMIN)
    expect(provider?.useFactory?.({}, { now: () => at })).toBeInstanceOf(DataRequestsAdmin)
  })

  it('names the permission of each route: view for the domains, either for the list, block to change it', () => {
    const permission = (name: keyof AdminDataRequestsController): readonly string[] =>
      requiredOf(AdminDataRequestsController, Reflect.get(AdminDataRequestsController.prototype, name))

    expect(permission('hosts')).toEqual([PERMISSION.RequestsView])
    expect(permission('blocked')).toEqual([PERMISSION.RequestsView, PERMISSION.RequestsBlock])
    expect(permission('block')).toEqual([PERMISSION.RequestsBlock])
    expect(permission('unblock')).toEqual([PERMISSION.RequestsBlock])
  })

  it('answers the domains and the list, blocks a domain, and takes it off', async () => {
    const controller = controllerOf()
    expect(await controller.hosts()).toEqual({ days: 30, total: 0, hosts: [] })
    expect(await controller.block({ domain: 'https://Bad.example/x' })).toEqual({
      domains: [{ domain: 'bad.example', blockedAt: at.toISOString() }]
    })
    expect((await controller.blocked()).domains).toHaveLength(1)
    expect(await controller.unblock('bad.example')).toEqual({ domains: [] })
  })

  it('answers 404 for a domain that is not on the list, and 400 for a text that is no domain', async () => {
    const controller = controllerOf()
    await expect(controller.unblock('bad.example')).rejects.toBeInstanceOf(NotFoundException)
    await expect(controller.block({ domain: 'not a domain' })).rejects.toBeInstanceOf(BadRequestException)
  })
})
