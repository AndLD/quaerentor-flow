import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Post
} from '@nestjs/common'
import {
  API_ERROR_CODE,
  type ContactSales,
  contactSalesSchema,
  type ContactSalesSent,
  CUSTOM_PLAN_ID,
  type Plans
} from '@quaerentor/contracts'
import { LIMIT_KIND, LimitedByAddress } from '../../http/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { PLAN_CATALOG, type PlanCatalog } from '../application/plan-catalog.js'
import { SALES_REQUEST_FAILURE, SALES_REQUESTS, type SalesRequests } from '../application/sales-requests.js'

/** The plans of the service with their names, limits and prices (the route `listPlans`), open to everyone: the website's plans page shows what holds now. */
@Controller('plans')
export class PublicPlansController {
  constructor(
    @Inject(PLAN_CATALOG) private readonly catalog: PlanCatalog,
    @Inject(SALES_REQUESTS) private readonly requests: SalesRequests
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(): Answer<Plans> {
    return this.catalog.listPublic()
  }

  /**
   * The form of the card "Contact sales" (the route `contactSales`), open to visitors: limited by address like the open routes of the library and
   * more tightly, taken only while an admin shows the card, cut to length by its schema, kept as text and never logged or sent on. The answer says
   * nothing of what was sent.
   */
  @Post('contact')
  @HttpCode(200)
  @LimitedByAddress(LIMIT_KIND.Submission)
  @Header('Cache-Control', 'no-store')
  async contact(@Body(new ZodValidationPipe(contactSalesSchema)) request: ContactSales): Promise<ContactSalesSent> {
    if (!(await this.catalog.isShown(CUSTOM_PLAN_ID))) throw new NotFoundException('No such form')
    const sent = await this.requests.send({ name: request.name, email: request.email, message: request.message })
    if (!sent.ok && sent.error === SALES_REQUEST_FAILURE.Full) {
      throw new HttpException(
        { code: API_ERROR_CODE.TooManyAttempts, message: 'Too many requests wait for an answer: try again later' },
        HttpStatus.TOO_MANY_REQUESTS
      )
    }
    return { sent: true }
  }
}
