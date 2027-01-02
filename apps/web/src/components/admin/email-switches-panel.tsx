'use client'

import {
  EMAILS_PRICE_PER_1000_MAX,
  type EmailKindGroupState,
  type EmailKinds,
  type EmailSettings,
  type EmailSwitch,
  type EmailSwitchGroup,
  emailSwitchGroupSchema,
  OTHER_EMAIL_KIND,
  setEmailSettingsSchema,
  setEmailSwitchSchema
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useId, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { PendingLabel } from '@/components/account/pending-label'
import { TextField } from '@/components/account/text-field'
import { SettingsCard } from '@/components/settings/settings-card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'

const OTHER_NAMES: ReadonlySet<string> = new Set(Object.values(OTHER_EMAIL_KIND))

/**
 * The kinds of email and their switches (I-253): those to every user, those to one person, and those always sent, with a switch for the first two; and
 * the price of 1,000 emails, the number of the month that the admins are warned at, and whether the user pool sends the codes through SES.
 */
export function EmailSwitchesPanel({ initial }: { initial: EmailKinds }): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  const [groups, setGroups] = useState(initial.groups)
  const [settings, setSettings] = useState(initial.settings)
  return (
    <div className="grid gap-6">
      <SettingsCard title={t('title')} lead={t('lead')}>
        {!initial.emailsSent && (
          <p role="note" className="rounded-lg border p-3 text-sm text-muted-foreground">
            {t('notSent')}
          </p>
        )}
        <ul className="grid gap-4">
          {groups.map((group) => {
            const target = emailSwitchGroupSchema.safeParse(group.group)
            return target.success ? (
              <SwitchedGroupRow
                key={group.group}
                group={group}
                target={target.data}
                onSwitched={({ group: name, enabled }) => {
                  setGroups((current) => current.map((each) => (each.group === name ? { ...each, enabled } : each)))
                }}
              />
            ) : (
              <FixedGroupRow key={group.group} group={group} />
            )
          })}
        </ul>
      </SettingsCard>
      <SettingsRow settings={settings} onChanged={setSettings} />
    </div>
  )
}

function KindName({ kind }: { kind: string }): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  const names = useTranslations('Notifications')
  return <>{OTHER_NAMES.has(kind) ? t(`others.${kind}`) : names(`kinds.${kind}`)}</>
}

/** What a group shows of itself: its words and the kinds it holds. */
function GroupWords({ group, textId }: { group: EmailKindGroupState; textId: string }): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  return (
    <div className="grid min-w-0 flex-1 gap-1">
      <p className="font-medium wrap-anywhere" id={textId}>
        {t(`groups.${group.group}.name`)}
      </p>
      <p className="text-sm text-muted-foreground wrap-anywhere">{t(`groups.${group.group}.tells`)}</p>
    </div>
  )
}

function GroupKinds({ group }: { group: EmailKindGroupState }): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  return (
    <details>
      <summary className="cursor-pointer text-sm text-muted-foreground">
        {t('kindsOf', { count: group.kinds.length })}
      </summary>
      <ul className="mt-2 grid gap-1 text-sm">
        {group.kinds.map((kind) => (
          <li key={kind} className="wrap-anywhere">
            <KindName kind={kind} />
          </li>
        ))}
      </ul>
    </details>
  )
}

/** The group that is always sent: what it holds, and no switch. */
function FixedGroupRow({ group }: { group: EmailKindGroupState }): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  const textId = useId()
  return (
    <li data-testid={`email-group-${group.group}`} className="grid gap-2 border-b pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <GroupWords group={group} textId={textId} />
        <span className="text-sm text-muted-foreground">{t('alwaysSent')}</span>
      </div>
      <GroupKinds group={group} />
    </li>
  )
}

/** A group with a switch: what it holds, and the switch, whose answer the page keeps. */
function SwitchedGroupRow({
  group,
  target,
  onSwitched
}: {
  group: EmailKindGroupState
  target: EmailSwitchGroup
  onSwitched: (switched: EmailSwitch) => void
}): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  const [api] = useState(() => createApiClient())
  const switchId = useId()
  const textId = useId()
  const enabled = group.enabled === true
  const form = useApiForm({
    schema: setEmailSwitchSchema,
    send: (body) => api.PUT('/admin/emails/switches/{group}', { params: { path: { group: target } }, body }),
    onSuccess: (_body, switched) => {
      onSwitched(switched)
    }
  })
  return (
    <li data-testid={`email-group-${group.group}`} className="grid gap-2 border-b pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <GroupWords group={group} textId={textId} />
        <label htmlFor={switchId} className="flex items-center gap-2 text-sm">
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            className="size-5 accent-primary"
            checked={enabled}
            disabled={form.pending}
            aria-describedby={textId}
            onChange={(event) => {
              void form.run({ enabled: event.target.checked })
            }}
          />
          {enabled ? t('on') : t('off')}
        </label>
      </div>
      <GroupKinds group={group} />
      <FormFailure failure={form.failure} />
    </li>
  )
}

/** The price, the warning of the month and the provider of the codes, each a change of its own to the audit log. */
function SettingsRow({
  settings,
  onChanged
}: {
  settings: EmailSettings
  onChanged: (settings: EmailSettings) => void
}): JSX.Element {
  const t = useTranslations('AdminEmailSwitches')
  const [api] = useState(() => createApiClient())
  const [price, setPrice] = useState(String(settings.pricePer1000))
  const [warnAt, setWarnAt] = useState(String(settings.warnAt))
  const codesId = useId()
  const form = useApiForm({
    schema: setEmailSettingsSchema,
    send: (body) => api.PUT('/admin/emails/settings', { body }),
    onSuccess: (_body, changed) => {
      onChanged(changed)
      setPrice(String(changed.pricePer1000))
      setWarnAt(String(changed.warnAt))
    }
  })
  return (
    <SettingsCard title={t('settingsTitle')} lead={t('settingsLead')}>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          const body = {
            ...(Number(price) !== settings.pricePer1000 && { pricePer1000: Number(price) }),
            ...(Number(warnAt) !== settings.warnAt && { warnAt: Number(warnAt) })
          }
          if (Object.keys(body).length > 0) void form.run(body)
        }}
      >
        <TextField
          name="pricePer1000"
          type="text"
          inputMode="decimal"
          label={t('price')}
          hint={t('priceHint', { largest: EMAILS_PRICE_PER_1000_MAX })}
          value={price}
          error={form.invalid.includes('pricePer1000') ? t('priceError') : undefined}
          onChange={(event) => {
            setPrice(event.target.value)
          }}
        />
        <TextField
          name="warnAt"
          type="text"
          inputMode="numeric"
          label={t('warnAt')}
          hint={t('warnAtHint')}
          value={warnAt}
          error={form.invalid.includes('warnAt') ? t('warnAtError') : undefined}
          onChange={(event) => {
            setWarnAt(event.target.value)
          }}
        />
        <FormFailure failure={form.failure} />
        <Button type="submit" className="w-fit" disabled={form.pending}>
          <PendingLabel pending={form.pending} label={t('save')} pendingLabel={t('saving')} />
        </Button>
      </form>
      <div className="grid gap-1">
        <div className="flex items-start gap-2 text-sm">
          <Checkbox
            id={codesId}
            checked={settings.codesBySes}
            disabled={form.pending}
            onCheckedChange={(state) => {
              void form.run({ codesBySes: state === true })
            }}
          />
          <label htmlFor={codesId} className="pt-0.5">
            {t('codesBySes')}
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{t('codesBySesHint')}</p>
      </div>
    </SettingsCard>
  )
}
