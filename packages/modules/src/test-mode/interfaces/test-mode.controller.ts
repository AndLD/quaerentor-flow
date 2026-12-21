import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  Req,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UseGuards
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type ApiErrorCode,
  type Run,
  type StartTestRun,
  startTestRunSchema,
  type TestMode as TestModeAnswer,
  type TestRefusalAnswer,
  type TestResidenceAnswer,
  testResidenceSchema,
  type TestPostStatus,
  type SetupMark,
  type SetupMarked,
  setupMarkSchema
} from '@quaerentor/contracts'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { RUN_FAILURE, runAnswerOf } from '../../runs/index.js'
import { TEST_FAILURE, TEST_MODE, type TestMode, type TestStartRefusal } from '../application/test-mode.js'
import { TEST_POST_FAILURE, TEST_POSTS, type TestPostFailure, type TestPosts } from '../application/test-posts.js'

const tooMany = (code: ApiErrorCode, message: string): HttpException =>
  new HttpException({ code, message }, HttpStatus.TOO_MANY_REQUESTS)

/** The HTTP error of a test run that did not start, with the code the pages tell the user by. */
function refusal({ failure }: TestStartRefusal): HttpException {
  switch (failure) {
    case TEST_FAILURE.ResidenceNeeded:
      return new ForbiddenException({
        code: API_ERROR_CODE.TestResidenceNeeded,
        message: 'Say first where you live'
      })
    case TEST_FAILURE.Closed:
      return new ForbiddenException({ code: API_ERROR_CODE.TestClosed, message: 'The test mode is closed to you' })
    case TEST_FAILURE.TopicRefused:
      return new UnprocessableEntityException({
        code: API_ERROR_CODE.TestTopicRefused,
        message: 'A topic of the bot is not served by the test mode'
      })
    case TEST_FAILURE.JudgementsUsed:
      return tooMany(API_ERROR_CODE.TestJudgementsUsed, "The day's judgements of topics are used up")
    case RUN_FAILURE.TestAddressUsed:
      return tooMany(API_ERROR_CODE.TestAddressUsed, 'The test runs of this network address are used up')
    case TEST_FAILURE.Region:
      return new ForbiddenException({ code: API_ERROR_CODE.TestRegion, message: 'No test run in your country' })
    case TEST_FAILURE.NoKeyRoom:
    case RUN_FAILURE.TestServiceFull:
      return new ServiceUnavailableException({
        code: API_ERROR_CODE.TestBusy,
        message: 'The service has no room for a test run now'
      })
    case RUN_FAILURE.TestRunsUsed:
      return tooMany(API_ERROR_CODE.TestRunsUsed, 'The test runs are used up')
    case RUN_FAILURE.TestRunsToday:
      return tooMany(API_ERROR_CODE.TestRunsToday, "The day's test runs are used up")
    case RUN_FAILURE.Running:
      return new ConflictException({ code: API_ERROR_CODE.RunInProgress, message: 'The bot is running a run already' })
    case RUN_FAILURE.Previewing:
      return new ConflictException({
        code: API_ERROR_CODE.PreviewInProgress,
        message: 'A preview of the bot is being written'
      })
    case RUN_FAILURE.Blocked:
      return new ConflictException({ code: API_ERROR_CODE.BotOwnerBlocked, message: "The bot's user is blocked" })
    case RUN_FAILURE.Deleting:
      return new ConflictException({
        code: API_ERROR_CODE.BotOwnerDeleting,
        message: "The bot's account is being deleted"
      })
    default:
      return new NotFoundException('No such bot')
  }
}

/** The HTTP error of a test post that is not sent. */
function postRefusal(failure: TestPostFailure): HttpException {
  return failure === TEST_POST_FAILURE.NoChat
    ? new ConflictException({ code: API_ERROR_CODE.TelegramNotJoined, message: 'No Telegram chat is joined' })
    : new NotFoundException('No such test run')
}

/** What a request says of where it comes from. */
interface AddressedRequest {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>
  readonly socket: { readonly remoteAddress?: string | undefined }
}

/**
 * The network address of a request. The edge's proxy sets `X-Forwarded-For` to the address it took the request from, so its last entry is
 * that one, whatever a client sent before it; without a proxy the connection's own is taken.
 */
export function addressOf({ headers, socket }: AddressedRequest): string | undefined {
  const forwarded = [headers['x-forwarded-for']].flat().join(',')
  const last = forwarded.split(',').at(-1)?.trim()
  return last === undefined || last === '' ? socket.remoteAddress : last
}

/** The test mode (the routes `getTestMode` to `sendTestPost`). */
@Controller()
@UseGuards(SignedIn)
export class TestModeController {
  constructor(
    @Inject(TEST_MODE) private readonly mode: TestMode,
    @Inject(TEST_POSTS) private readonly posts: TestPosts
  ) {}

  @Get('bots/:botId/runs/:runId/test-post')
  postStatus(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string
  ): Answer<TestPostStatus> {
    return this.posts.status(user, botId, runId).then((result) => {
      if (!result.ok) throw postRefusal(result.error)
      return result.value
    })
  }

  @Post('bots/:botId/runs/:runId/test-post')
  @HttpCode(200)
  send(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Param('runId') runId: string
  ): Answer<{ queued: true }> {
    return this.posts.send(user, botId, runId).then((result) => {
      if (!result.ok) throw postRefusal(result.error)
      return { queued: true as const }
    })
  }

  @Get('bots/:botId/test-refusal')
  refusalOfBot(@CurrentUser() user: User, @Param('botId') botId: string): Answer<TestRefusalAnswer> {
    return this.mode.refusalOfBot(user, botId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      return result.value
    })
  }

  @Post('bots/:botId/test-refusal/report')
  @HttpCode(200)
  report(@CurrentUser() user: User, @Param('botId') botId: string): Answer<TestRefusalAnswer> {
    return this.mode.report(user, botId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      return result.value
    })
  }

  @Get('test-mode')
  status(@CurrentUser() user: User): Answer<TestModeAnswer> {
    return this.mode.status(user)
  }

  @Put('test-mode/residence')
  answer(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(testResidenceSchema)) body: TestResidenceAnswer
  ): Answer<TestModeAnswer> {
    return this.mode.answer(user.id, body.outside).then(() => this.mode.status(user))
  }

  @Post('test-mode/setup-marks')
  @HttpCode(200)
  mark(
    @CurrentUser() user: User,
    @Body(new ZodValidationPipe(setupMarkSchema)) { step }: SetupMark
  ): Answer<SetupMarked> {
    return this.mode.markSetup(user.id, step).then(() => ({ marked: true as const }))
  }

  @Post('test-mode/wait')
  @HttpCode(200)
  wait(@CurrentUser() user: User): Answer<TestModeAnswer> {
    return this.mode.waitFor(user.id).then(() => this.mode.status(user))
  }

  @Post('bots/:botId/runs/test')
  @HttpCode(200)
  start(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(startTestRunSchema)) body: StartTestRun,
    @Req() request: AddressedRequest
  ): Answer<Run> {
    return this.mode.start(user, botId, body.timeZone, addressOf(request), body.wider).then((result) => {
      if (!result.ok) throw refusal(result.error)
      return runAnswerOf(result.value)
    })
  }
}
