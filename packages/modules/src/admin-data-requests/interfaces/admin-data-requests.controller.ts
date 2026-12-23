import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Post
} from '@nestjs/common'
import {
  AUDIT_ACTION,
  AUDIT_TARGET,
  PERMISSION,
  blockDomainSchema,
  blockedDomainOf,
  type BlockDomain,
  type BlockedDomainList,
  type DataRequestHostList
} from '@quaerentor/contracts'
import { Audited, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { DATA_REQUESTS_ADMIN, type DataRequestsAdmin } from '../application/data-requests-admin.js'

/** The users' data requests in the admin area (task 13.10): each route names the permission it needs. */
@Controller('admin/data-requests')
export class AdminDataRequestsController {
  constructor(@Inject(DATA_REQUESTS_ADMIN) private readonly requests: DataRequestsAdmin) {}

  @Get()
  @Requires(PERMISSION.RequestsView)
  @Header('Cache-Control', 'no-store')
  hosts(): Answer<DataRequestHostList> {
    return this.requests.hosts()
  }

  @Get('blocked')
  @Requires(PERMISSION.RequestsView, PERMISSION.RequestsBlock)
  @Header('Cache-Control', 'no-store')
  blocked(): Answer<BlockedDomainList> {
    return this.requests.blocked()
  }

  @Post('blocked')
  @Requires(PERMISSION.RequestsBlock)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.DomainBlock, ({ body }) => ({
    type: AUDIT_TARGET.Domain,
    id: blockedDomainOf((body as BlockDomain).domain)
  }))
  block(@Body(new ZodValidationPipe(blockDomainSchema)) { domain }: BlockDomain): Answer<BlockedDomainList> {
    return this.requests.block(domain).then((list) => {
      if (list === null) throw new BadRequestException('Not a domain name')
      return list
    })
  }

  @Delete('blocked/:domain')
  @Requires(PERMISSION.RequestsBlock)
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.DomainUnblock, ({ params }) => ({ type: AUDIT_TARGET.Domain, id: params['domain'] ?? null }))
  unblock(@Param('domain') domain: string): Answer<BlockedDomainList> {
    return this.requests.unblock(domain).then((list) => {
      if (list === null) throw new NotFoundException('That domain is not blocked')
      return list
    })
  }
}
