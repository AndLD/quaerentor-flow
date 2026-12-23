import {
  type CallHandler,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
  type NestInterceptor,
  SetMetadata
} from '@nestjs/common'
import type { AuditAction, AuditTarget } from '@quaerentor/contracts'
import { catchError, from, mergeMap, type Observable, throwError } from 'rxjs'
import type { User } from '../../accounts/index.js'
import { AUDIT_LOG, type AuditLog } from '../application/audit-log.js'

const AUDITED = 'auditedAction'

/** What a handler was asked, what it answered, and what it noted for the log. */
export interface AuditedCall {
  readonly params: Readonly<Record<string, string>>
  readonly body: unknown
  readonly answer: unknown
  readonly note: Readonly<Record<string, unknown>>
}

/** What a call did: its target and what was set; nothing when it changed nothing. */
export type AuditedTarget = {
  readonly type: AuditTarget
  readonly id: string | null
  readonly change?: Readonly<Record<string, unknown>>
} | null

/** One target, or one for each of several that a call did the action to (a number of people let in at once keep an entry each). */
export type AuditedTargets = AuditedTarget | readonly NonNullable<AuditedTarget>[]

export interface Audit {
  readonly action: AuditAction
  readonly of: (call: AuditedCall) => AuditedTargets
}

/** The action of a handler of the admin area: after it succeeds, the log keeps who did it, to what, and what was set. */
export const Audited = (action: AuditAction, of: (call: AuditedCall) => AuditedTargets): MethodDecorator =>
  SetMetadata(AUDITED, { action, of } satisfies Audit)

/** What a handler records: its action and what it did; none when it names none. */
export const auditedOf = (handler: object): Audit | undefined =>
  Reflect.getMetadata(AUDITED, handler) as Audit | undefined

interface AuditedRequest {
  readonly user: User
  readonly params: Record<string, string>
  readonly body: unknown
  auditNote?: Record<string, unknown>
  auditRefused?: AuditedTarget
}

/** Notes what the log should say of the action that the handler alone knows, such as the name of what it removes. */
export const AuditNote = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<AuditedRequest>()
  return (note: Readonly<Record<string, unknown>>): void => {
    request.auditNote = { ...request.auditNote, ...note }
  }
})
export type AuditNoter = (note: Readonly<Record<string, unknown>>) => void

/** Notes that the refusal the handler is about to throw still kept something, such as a run recorded as skipped (I-127). */
export const AuditRefusal = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest<AuditedRequest>()
  return (kept: NonNullable<AuditedTarget>): void => {
    request.auditRefused = kept
  }
})
export type AuditRefuser = (kept: NonNullable<AuditedTarget>) => void

/**
 * Writes the entry of every action of the admin area (task 13.8) once it has succeeded, before the answer goes, and of a refused one that the
 * handler notes as having kept something (I-127). Any other request refused or failed changed nothing. An entry that cannot be written fails
 * the request, so that the admin knows.
 */
@Injectable()
export class Auditing implements NestInterceptor {
  private readonly errors = new Logger(Auditing.name)

  constructor(@Inject(AUDIT_LOG) private readonly log: AuditLog) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const audit = auditedOf(context.getHandler())
    if (audit === undefined) return next.handle()
    const request = (): AuditedRequest => context.switchToHttp().getRequest<AuditedRequest>()
    return next.handle().pipe(
      catchError((refusal: unknown) => {
        const { user, auditRefused } = request()
        if (auditRefused === undefined) return throwError(() => refusal)
        return from(this.write(user, audit.action, auditRefused)).pipe(mergeMap(() => throwError(() => refusal)))
      }),
      mergeMap(async (answer: unknown) => {
        const { user, params, body, auditNote = {} } = request()
        const done = audit.of({ params, body, answer, note: auditNote })
        // Every target is tried, so that one entry that cannot be written does not keep the others out of the log; the first failure is thrown after
        const failures: unknown[] = []
        for (const target of Array.isArray(done) ? (done as readonly AuditedTarget[]) : [done as AuditedTarget]) {
          try {
            await this.write(user, audit.action, target)
          } catch (error) {
            failures.push(error)
          }
        }
        if (failures.length > 0) throw failures[0]
        return answer
      })
    )
  }

  private async write(user: User, action: AuditAction, target: AuditedTarget): Promise<void> {
    if (target === null) return
    const { type, id, change } = target
    const entry = { actorId: user.id, action, target: { type, id }, ...(change !== undefined && { change }) }
    try {
      await this.log.record(entry)
    } catch (error) {
      // The action is done: the server's log keeps what the audit log could not, ids and settings only
      this.errors.error(`An audit entry could not be written: ${JSON.stringify(entry)}`)
      throw error
    }
  }
}
