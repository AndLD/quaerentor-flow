import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type BotIdea,
  type CreateBotIdea,
  createBotIdeaSchema,
  type IdeaAllowance
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { TEST_FAILURE } from '../../test-mode/index.js'
import { BOT_IDEAS, type BotIdeas, IDEA_FAILURE, type IdeaFailure } from '../application/bot-ideas.js'

/** The HTTP error of a sentence that the model is not asked about, with the code the pages tell the user by. */
function refusal(failure: IdeaFailure): HttpException {
  if (typeof failure === 'object') {
    return new UnprocessableEntityException({
      code: API_ERROR_CODE.SentenceLimit,
      message: `The plan allows a sentence of at most ${String(failure.limit)} characters`
    })
  }
  switch (failure) {
    case IDEA_FAILURE.Used:
      return new HttpException(
        { code: API_ERROR_CODE.IdeasUsed, message: "The day's bots from a sentence are used up" },
        HttpStatus.TOO_MANY_REQUESTS
      )
    case TEST_FAILURE.ResidenceNeeded:
      return new ForbiddenException({
        code: API_ERROR_CODE.TestResidenceNeeded,
        message: 'Say first where you live'
      })
    case TEST_FAILURE.Closed:
      return new ForbiddenException({ code: API_ERROR_CODE.TestClosed, message: 'The test mode is closed to you' })
    case TEST_FAILURE.Region:
      return new ForbiddenException({ code: API_ERROR_CODE.TestRegion, message: 'Not served in your country' })
    default:
      return new ServiceUnavailableException({
        code: API_ERROR_CODE.TestBusy,
        message: "The service's keys have no room now"
      })
  }
}

/** A bot set up from one sentence (the routes `createBotIdea` and `getBotIdea`). */
@Controller('bot-ideas')
@UseGuards(SignedIn)
export class BotIdeasController {
  constructor(@Inject(BOT_IDEAS) private readonly ideas: BotIdeas) {}

  @Post()
  @HttpCode(200)
  create(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(createBotIdeaSchema)) body: CreateBotIdea
  ): Answer<BotIdea> {
    return this.ideas.create(user, body).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return result.value
    })
  }

  /** Declared before `:ideaId`, which would take its name for an id. */
  @Get('allowance')
  allowance(@CurrentUser() user: User): Answer<IdeaAllowance> {
    return this.ideas.allowance(user.id)
  }

  @Get(':ideaId')
  read(@CurrentUser() user: User, @Param('ideaId', ParseUUIDPipe) ideaId: string): Answer<BotIdea> {
    return this.ideas.read(user.id, ideaId).then((idea) => {
      if (idea === null) throw new NotFoundException('No such idea')
      return idea
    })
  }
}
