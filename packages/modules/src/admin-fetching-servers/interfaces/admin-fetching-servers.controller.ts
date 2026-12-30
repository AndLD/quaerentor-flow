import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UnprocessableEntityException
} from '@nestjs/common'
import {
  addFetchingServerSchema,
  API_ERROR_CODE,
  AUDIT_ACTION,
  AUDIT_TARGET,
  checkFetchingServerSchema,
  fetcherNameSchema,
  MAIN_FETCHER,
  FETCHER_PROBLEM,
  pauseFetchingServerSchema,
  PERMISSION,
  removeFetchingServerSchema,
  saveFetchingRulesSchema,
  type AddedFetchingServer,
  type AddFetchingServer,
  type CheckedFetchingServer,
  type CheckFetchingServer,
  type FetchingServers,
  type PauseFetchingServer,
  type RemoveFetchingServer,
  type SaveFetchingRules
} from '@quaerentor/contracts'
import { Audited, type AuditedCall, type AuditedTarget, Requires } from '../../access/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  FetcherRefusal,
  FETCHING_SERVERS_ADMIN,
  type FetchingServersAdmin,
  FetchingVersionChanged,
  ServerIsBusy,
  SourcesWouldBeUnread
} from '../application/fetching-servers-admin.js'

/** The name of a server in a path, or 404 for what cannot be one. */
function nameOf(name: string): string {
  // The main server is named in a path to be refused, with its reason, and not to be unknown
  if (name === MAIN_FETCHER) return name
  const parsed = fetcherNameSchema.safeParse(name)
  if (!parsed.success) throw new NotFoundException('No such fetching server')
  return parsed.data
}

/** What an entry of the log says of a server: its name and what was asked, never a secret and never the address it is asked on. */
const serverTarget = (call: AuditedCall, change?: Readonly<Record<string, unknown>>): AuditedTarget => ({
  type: AUDIT_TARGET.FetchingServer,
  id: call.params['name'] ?? null,
  ...(change !== undefined && { change })
})

/** The HTTP error of a change that did not happen. */
function refusal(error: unknown): unknown {
  if (error instanceof FetcherRefusal) {
    if (error.problem === FETCHER_PROBLEM.NoSuchServer) {
      return new NotFoundException({ code: API_ERROR_CODE.NotFound, message: error.problem })
    }
    return new UnprocessableEntityException({ code: API_ERROR_CODE.FetcherRefused, message: error.problem })
  }
  if (error instanceof FetchingVersionChanged) {
    return new ConflictException({ code: API_ERROR_CODE.FetchingChanged, message: error.message })
  }
  if (error instanceof SourcesWouldBeUnread) {
    return new ConflictException({ code: API_ERROR_CODE.FetchingUnread, message: error.message })
  }
  if (error instanceof ServerIsBusy) {
    return new ConflictException({ code: API_ERROR_CODE.FetchingBusy, message: error.message })
  }
  return error
}

async function answering<T>(work: Promise<T>): Promise<T> {
  try {
    return await work
  } catch (error) {
    throw refusal(error)
  }
}

/**
 * The fetching servers in the admin area (task 28.10), for the permission `fetchers.manage` alone, which only the super-admin's role has at first: a false server could give false news
 * to every bot. Every change is in the audit log with what was asked and never a secret; every answer is kept from every cache, since it may hold the secret of a server this once.
 */
@Controller('admin/fetching-servers')
@Requires(PERMISSION.FetchersManage)
export class AdminFetchingServersController {
  constructor(@Inject(FETCHING_SERVERS_ADMIN) private readonly servers: FetchingServersAdmin) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Answer<FetchingServers> {
    return this.servers.view()
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.FetcherAdd, (call) => ({
    type: AUDIT_TARGET.FetchingServer,
    id: (call.body as AddFetchingServer).name,
    change: {
      name: (call.body as AddFetchingServer).name,
      publicAddress: (call.body as AddFetchingServer).publicAddress
    }
  }))
  add(@Body(new ZodValidationPipe(addFetchingServerSchema)) body: AddFetchingServer): Answer<AddedFetchingServer> {
    return answering(this.servers.add(body))
  }

  @Put('rules')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.FetcherReads, (call) => ({
    type: AUDIT_TARGET.FetchingServer,
    id: null,
    change: { rules: (call.body as SaveFetchingRules).rules }
  }))
  save(@Body(new ZodValidationPipe(saveFetchingRulesSchema)) body: SaveFetchingRules): Answer<FetchingServers> {
    return answering(this.servers.saveRules(body))
  }

  @Post(':name/check')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.FetcherCheck, (call) => serverTarget(call, { ...(call.body as CheckFetchingServer) }))
  check(
    @Param('name') name: string,
    @Body(new ZodValidationPipe(checkFetchingServerSchema)) body: CheckFetchingServer
  ): Answer<CheckedFetchingServer> {
    return answering(this.servers.check(nameOf(name), body.trustNewCertificate))
  }

  @Post(':name/pause')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.FetcherPause, (call) => serverTarget(call, { ...(call.body as PauseFetchingServer) }))
  pause(
    @Param('name') name: string,
    @Body(new ZodValidationPipe(pauseFetchingServerSchema)) body: PauseFetchingServer
  ): Answer<FetchingServers> {
    return answering(this.servers.pause(nameOf(name), body.paused, body.confirmed))
  }

  @Post(':name/secret')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.FetcherSecret, (call) => serverTarget(call))
  secret(@Param('name') name: string): Answer<AddedFetchingServer> {
    return answering(this.servers.replaceSecret(nameOf(name)))
  }

  @Post(':name/remove')
  @Header('Cache-Control', 'no-store')
  @Audited(AUDIT_ACTION.FetcherRemove, (call) => serverTarget(call, { ...(call.body as RemoveFetchingServer) }))
  remove(
    @Param('name') name: string,
    @Body(new ZodValidationPipe(removeFetchingServerSchema)) body: RemoveFetchingServer
  ): Answer<FetchingServers> {
    return answering(this.servers.remove(nameOf(name), body.withoutWaiting))
  }
}
