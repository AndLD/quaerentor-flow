import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Put,
  ServiceUnavailableException,
  UseGuards
} from '@nestjs/common'
import {
  API_KEY_PROVIDER,
  apiKeySchema,
  type ApiKey,
  type ApiKeyList,
  type ApiKeyProvider,
  type ApiKeyStatus as ApiKeyAnswer
} from '@quaerentor/contracts'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { API_KEYS, type ApiKeys, type ApiKeyStatus } from '../application/api-keys.js'
import type { User } from '../domain/user.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

const answerOf = ({ provider, hint, updatedAt }: ApiKeyStatus): ApiKeyAnswer => ({
  provider,
  hint,
  updatedAt: updatedAt.toISOString()
})

/** A provider named by the path, or 404 for one the service does not know. */
function providerOf(name: string): ApiKeyProvider {
  const provider = Object.values(API_KEY_PROVIDER).find((known) => known === name)
  if (provider === undefined) throw new NotFoundException('No such provider')
  return provider
}

/** The signed-in user's keys of the search and the model (the routes `listApiKeys` to `deleteApiKey`); a key is never answered back. */
@Controller('account/keys')
@UseGuards(SignedIn)
export class ApiKeysController {
  constructor(@Inject(API_KEYS) private readonly keys: ApiKeys) {}

  @Get()
  list(@CurrentUser() user: User): Answer<ApiKeyList> {
    return this.keys.list(user.id).then((keys) => ({ keys: keys.map(answerOf) }))
  }

  @Put(':provider')
  save(
    @CurrentUser() user: User,
    @Param('provider') name: string,
    @Body(new ZodValidationPipe(apiKeySchema)) body: ApiKey
  ): Answer<ApiKeyAnswer> {
    return this.keys.save(user.id, providerOf(name), body.key).then((status) => {
      if (status === null) throw new ServiceUnavailableException('The secrets cannot be kept now')
      return answerOf(status)
    })
  }

  @Delete(':provider')
  delete(@CurrentUser() user: User, @Param('provider') name: string): Answer<{ deleted: true }> {
    return this.keys.delete(user.id, providerOf(name)).then((deleted) => {
      if (!deleted) throw new NotFoundException('No key of this provider')
      return { deleted: true as const }
    })
  }
}
