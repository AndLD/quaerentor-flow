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
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  API_KEY_PROVIDER,
  apiKeySchema,
  type ApiKey,
  type ApiKeyList,
  type ApiKeyProvider,
  type ApiKeyStatus as ApiKeyAnswer
} from '@quaerentor/contracts'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import {
  API_KEY_FAILURE,
  API_KEYS,
  type ApiKeyFailure,
  type ApiKeys,
  type ApiKeyStatus
} from '../application/api-keys.js'
import type { User } from '../domain/user.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

const answerOf = ({ provider, hint, state, updatedAt }: ApiKeyStatus): ApiKeyAnswer => ({
  provider,
  hint,
  state,
  updatedAt: updatedAt.toISOString()
})

/** The HTTP error of a key that was not saved. */
function keyRefusal(failure: ApiKeyFailure): Error {
  if (failure === API_KEY_FAILURE.Refused) return new UnprocessableEntityException('The provider refused the key')
  if (failure === API_KEY_FAILURE.NotConfigured) {
    return new ServiceUnavailableException('The secrets cannot be kept now')
  }
  return new ServiceUnavailableException({
    code: API_ERROR_CODE.ProviderUnavailable,
    message: 'The provider does not answer now'
  })
}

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
  async list(@CurrentUser() user: User): Promise<ApiKeyList> {
    const [keys, serviceKeys] = await Promise.all([this.keys.list(user.id), this.keys.onServiceKeys(user.id)])
    return { keys: keys.map(answerOf), serviceKeys }
  }

  @Put(':provider')
  save(
    @CurrentUser() user: User,
    @Param('provider') name: string,
    @Body(new ZodValidationPipe(apiKeySchema)) body: ApiKey
  ): Answer<ApiKeyAnswer> {
    return this.keys.save(user.id, providerOf(name), body.key).then((result) => {
      if (!result.ok) throw keyRefusal(result.error)
      return answerOf(result.value)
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
