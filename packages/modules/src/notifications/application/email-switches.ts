import {
  EMAIL_KIND_GROUP,
  EMAIL_KIND_GROUP_OF,
  EMAIL_SWITCH_DEFAULT,
  EMAIL_SWITCH_GROUP,
  type EmailKinds,
  emailKindGroupOf,
  emailKindsOf,
  type EmailSettings,
  type EmailSwitch,
  type EmailSwitchGroup,
  EMAILS_PRICE_PER_1000_DEFAULT,
  EMAILS_WARN_AT_DEFAULT,
  type SetEmailSettings
} from '@quaerentor/contracts'
import type { Clock, NotificationKind } from '@quaerentor/kernel'
import { NOTIFICATION_KIND } from '@quaerentor/kernel'

/** What is kept of the switches and the settings of the emails: one row, with no row meaning the defaults. */
export interface StoredEmailSettings {
  readonly everyoneOn: boolean
  readonly oneOn: boolean
  /** The price of 1,000 emails in hundredths of a cent (US dollars times 10,000). */
  readonly pricePer1000E4: number
  readonly warnAt: number
  readonly codesBySes: boolean
}

export const DEFAULT_EMAIL_SETTINGS: StoredEmailSettings = {
  everyoneOn: EMAIL_SWITCH_DEFAULT[EMAIL_SWITCH_GROUP.Everyone],
  oneOn: EMAIL_SWITCH_DEFAULT[EMAIL_SWITCH_GROUP.One],
  pricePer1000E4: Math.round(EMAILS_PRICE_PER_1000_DEFAULT * 10_000),
  warnAt: EMAILS_WARN_AT_DEFAULT,
  codesBySes: false
}

export interface EmailSettingsStore {
  /** The settings, or the defaults when none was ever set. */
  read(): Promise<StoredEmailSettings>
  /** Changes what is named and answers the settings as they are now. */
  update(change: Partial<StoredEmailSettings>, at: Date): Promise<StoredEmailSettings>
}

/** The token of `EmailSwitches` among the providers. */
export const EMAIL_SWITCHES = Symbol('EmailSwitches')

const PRICE_SCALE = 10_000

/** The settings as the admins see them: the price in US dollars. */
const settingsOf = ({ pricePer1000E4, warnAt, codesBySes }: StoredEmailSettings): EmailSettings => ({
  pricePer1000: pricePer1000E4 / PRICE_SCALE,
  warnAt,
  codesBySes
})

/**
 * Which kinds of email the service sends (I-253): the group of each kind (the contracts' list) and the two switches of the groups. What is always sent is
 * never stopped; a kind of a group that is off is sent to nobody, whatever a person chose; a sending to every user may choose otherwise for itself (the
 * box "Also by email"). Whatever cannot be read is not guessed: the error goes to the caller, which is a job that the queue tries again.
 */
export class EmailSwitches {
  constructor(
    private readonly store: EmailSettingsStore,
    private readonly clock: Clock
  ) {}

  /**
   * Whether the email of the kind goes out. `byEmail` is what one sending chose of it: true sends it whatever the switch says, false sends none; only
   * a kind that is sent to every user takes it, and a kind that is always sent ignores it. A name that is not a kind (of an older version) follows the
   * switch of the emails to one person.
   */
  async allows(kind: string, byEmail?: boolean): Promise<boolean> {
    const group = emailKindGroupOf(kind) ?? EMAIL_KIND_GROUP.One
    if (group === EMAIL_KIND_GROUP.Always) return true
    if (group === EMAIL_KIND_GROUP.Everyone && byEmail !== undefined) return byEmail
    return this.isOn(group, await this.store.read())
  }

  /** Whether the emails of a group of kinds are sent by its switch. */
  async isGroupOn(group: EmailSwitchGroup): Promise<boolean> {
    return this.isOn(group, await this.store.read())
  }

  /** The kinds of notification whose email is not sent now: the settings of a person say so. */
  async offKinds(): Promise<ReadonlySet<NotificationKind>> {
    const settings = await this.store.read()
    const off = new Set<NotificationKind>()
    for (const kind of Object.values(NOTIFICATION_KIND)) {
      const group = EMAIL_KIND_GROUP_OF[kind]
      if (group !== EMAIL_KIND_GROUP.Always && !this.isOn(group, settings)) off.add(kind)
    }
    return off
  }

  /** The kinds in their groups, with the switches and the settings of the count. */
  async kinds(emailsSent: boolean): Promise<EmailKinds> {
    const stored = await this.store.read()
    return {
      emailsSent,
      groups: Object.values(EMAIL_KIND_GROUP).map((group) => ({
        group,
        enabled: group === EMAIL_KIND_GROUP.Always ? null : this.isOn(group, stored),
        kinds: [...emailKindsOf(group)]
      })),
      settings: settingsOf(stored)
    }
  }

  async settings(): Promise<StoredEmailSettings> {
    return this.store.read()
  }

  async set(group: EmailSwitchGroup, enabled: boolean): Promise<EmailSwitch> {
    const key = group === EMAIL_SWITCH_GROUP.Everyone ? 'everyoneOn' : 'oneOn'
    await this.store.update({ [key]: enabled }, this.clock.now())
    return { group, enabled }
  }

  async setSettings({ pricePer1000, warnAt, codesBySes }: SetEmailSettings): Promise<EmailSettings> {
    const stored = await this.store.update(
      {
        ...(pricePer1000 !== undefined && { pricePer1000E4: Math.round(pricePer1000 * PRICE_SCALE) }),
        ...(warnAt !== undefined && { warnAt }),
        ...(codesBySes !== undefined && { codesBySes })
      },
      this.clock.now()
    )
    return settingsOf(stored)
  }

  private isOn(group: EmailSwitchGroup | typeof EMAIL_KIND_GROUP.Always, settings: StoredEmailSettings): boolean {
    if (group === EMAIL_KIND_GROUP.Always) return true
    return group === EMAIL_SWITCH_GROUP.Everyone ? settings.everyoneOn : settings.oneOn
  }
}
