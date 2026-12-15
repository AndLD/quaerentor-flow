import { Controller, Get, UseGuards } from '@nestjs/common'
import type { Account } from '@news-bot/contracts'
import type { User } from '../domain/user.js'
import { accountAnswerOf } from './account-answer.js'
import { CurrentUser, SignedIn } from './signed-in.guard.js'

/** The signed-in user's own record (the route `getAccount`). */
@Controller('account')
@UseGuards(SignedIn)
export class AccountController {
  @Get()
  read(@CurrentUser() user: User): Account {
    return accountAnswerOf(user)
  }
}
