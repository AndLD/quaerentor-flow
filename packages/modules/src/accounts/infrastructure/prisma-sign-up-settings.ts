import type { Database } from '../../database/index.js'
import type { SignUpInitialiser } from '../application/server-admission.js'
import type { SignUpSettings } from '../application/sign-up-gate.js'
import { SIGN_UP_DEFAULTS, type SignUpSwitches } from '../domain/sign-up.js'

/** The one row of the switches; the default while an admin has set none. */
const ROW = 1

/** The store's part that the switches need: the client, or a transaction of it. */
type SettingsDatabase = Pick<Database, 'signUpSettings'>

export class PrismaSignUpSettings implements SignUpSettings, SignUpInitialiser {
  constructor(private readonly database: SettingsDatabase) {}

  async switches(): Promise<SignUpSwitches> {
    const row = await this.database.signUpSettings.findUnique({ where: { id: ROW } })
    return row === null ? SIGN_UP_DEFAULTS : { open: row.open, waitingList: row.waitingList, cap: row.cap }
  }

  async save(switches: SignUpSwitches, at: Date): Promise<void> {
    const data = { ...switches, updatedAt: at }
    await this.database.signUpSettings.upsert({ where: { id: ROW }, create: { id: ROW, ...data }, update: data })
  }

  async initialise(switches: SignUpSwitches, at: Date): Promise<boolean> {
    const data = [{ id: ROW, ...switches, updatedAt: at }]
    const { count } = await this.database.signUpSettings.createMany({ data, skipDuplicates: true })
    return count > 0
  }
}
