import {
  BOT_GIFTS,
  BOT_NEED,
  BotHolder,
  type BotGifting,
  type BotHolding,
  BotNeeds,
  GIFT_KIND,
  MANAGER_ACT,
  MANAGER_NOTICES,
  type ManagerNoticing,
  noteGift,
  tellOwner
} from '../../bot-access/index.js'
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
  type ApiKeyProvider,
  type ApiKeyStatus as ApiKeyAnswer,
  type BotApiKeyList,
  type BotsWithOwnKeys
} from '@quaerentor/contracts'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { API_KEY_FAILURE, API_KEYS, type ApiKeyStatus } from '../application/api-keys.js'
import {
  BOT_API_KEY_FAILURE,
  BOT_API_KEYS,
  type BotApiKeyFailure,
  type BotApiKeys
} from '../application/bot-api-keys.js'
import type { User } from '../domain/user.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

const answerOf = ({ provider, hint, state, updatedAt }: ApiKeyStatus): ApiKeyAnswer => ({
  provider,
  hint,
  state,
  updatedAt: updatedAt.toISOString()
})

/** The HTTP error of a key that was not saved. */
function keyRefusal(failure: BotApiKeyFailure): Error {
  if (failure === BOT_API_KEY_FAILURE.NotFound) return new NotFoundException('No such bot')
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

/** What the controller asks of the account's keys: which providers the owner has a key of (task I-233). */
interface AccountKeyList {
  list(userId: string): Promise<readonly ApiKeyStatus[]>
}

/** A bot's own keys of the search and the model (the routes `listBotApiKeys` to `deleteBotApiKey`); a key is never answered back. */
@Controller()
@UseGuards(SignedIn)
export class BotApiKeysController {
  constructor(
    @Inject(BOT_API_KEYS) private readonly keys: BotApiKeys,
    @Inject(API_KEYS) private readonly accountKeys: AccountKeyList,
    @Inject(MANAGER_NOTICES) private readonly notices: ManagerNoticing,
    @Inject(BOT_GIFTS) private readonly gifts: BotGifting
  ) {}

  @Get('account/keys/bots')
  ofUser(@CurrentUser() user: User): Answer<BotsWithOwnKeys> {
    return this.keys.ofUser(user.id).then((bots) => ({ bots }))
  }

  /** The bot's own keys by their hints, and which providers' key the owner's account has: a manager is told that the bot uses one, never a hint of it. */
  @Get('bots/:botId/keys')
  @BotNeeds(BOT_NEED.Manage)
  async list(@BotHolder() owner: BotHolding, @Param('botId') botId: string): Promise<BotApiKeyList> {
    const keys = await this.keys.list(owner.id, botId)
    if (keys === null) throw new NotFoundException('No such bot')
    return {
      keys: keys.map(answerOf),
      serviceKeys: await this.keys.onServiceKeys(owner.id),
      accountProviders: (await this.accountKeys.list(owner.id)).map(({ provider }) => provider)
    }
  }

  @Put('bots/:botId/keys/:provider')
  @BotNeeds(BOT_NEED.Manage)
  save(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('provider') name: string,
    @Body(new ZodValidationPipe(apiKeySchema)) body: ApiKey
  ): Answer<ApiKeyAnswer> {
    const provider = providerOf(name)
    return this.keys.save(owner.id, botId, provider, body.key).then(async (result) => {
      if (!result.ok) throw keyRefusal(result.error)
      await noteGift(this.gifts, owner, botId, GIFT_KIND.ApiKey, provider)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.KeyGiven)
      return answerOf(result.value)
    })
  }

  @Delete('bots/:botId/keys/:provider')
  @BotNeeds(BOT_NEED.Manage)
  delete(
    @BotHolder() owner: BotHolding,
    @Param('botId') botId: string,
    @Param('provider') name: string
  ): Answer<{ deleted: true }> {
    const provider = providerOf(name)
    return this.keys.delete(owner.id, botId, provider).then(async (deleted) => {
      if (!deleted) throw new NotFoundException('No key of this provider')
      await this.gifts.taken(botId, GIFT_KIND.ApiKey, provider)
      await tellOwner(this.notices, owner, botId, MANAGER_ACT.KeyRemoved)
      return { deleted: true as const }
    })
  }
}
