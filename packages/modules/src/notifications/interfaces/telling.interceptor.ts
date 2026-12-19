import { type CallHandler, type ExecutionContext, Inject, Injectable, type NestInterceptor } from '@nestjs/common'
import type { Notifier } from '@quaerentor/kernel'
import { mergeMap, type Observable } from 'rxjs'
import type { User } from '../../accounts/index.js'
import { type NotedRequest, NOTIFIER, TELL_TO, tellingOf } from '../../nest/index.js'

interface ToldRequest extends NotedRequest {
  readonly user?: User
  readonly params: Record<string, string>
}

/**
 * Sends the notification of every route that names one (`@Tells`), once the route's action has succeeded and before the answer goes: a
 * request refused or failed changed nothing. The `Notifier` fails no request.
 */
@Injectable()
export class TellingInterceptor implements NestInterceptor {
  constructor(@Inject(NOTIFIER) private readonly notifier: Notifier) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const telling = tellingOf(context.getHandler())
    if (telling === undefined) return next.handle()
    return next.handle().pipe(
      mergeMap(async (answer: unknown) => {
        const { user, params, changed } = context.switchToHttp().getRequest<ToldRequest>()
        const { kind, to, onChange } = telling
        if (onChange && changed !== true) return answer
        const subject = to === TELL_TO.Self ? user?.id : params['userId']
        if (to === TELL_TO.Admins) {
          await this.notifier.tellAdmins({ kind, ...(subject !== undefined && { params: { userId: subject } }) })
        } else if (subject !== undefined) await this.notifier.tell(subject, { kind })
        return answer
      })
    )
  }
}
