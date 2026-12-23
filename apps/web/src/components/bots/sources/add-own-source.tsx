'use client'

import { type BotSourceList, LIBRARY_KIND, type OwnSource, ownSourceSchema } from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, type RefObject, useId, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { FormStatus } from '@/components/account/form-status'
import { SelectField } from '@/components/account/select-field'
import { SubmitButton } from '@/components/account/submit-button'
import { TextField } from '@/components/account/text-field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Modal, ModalCancel } from '@/components/ui/modal'
import { useLeaveTexts } from '@/components/ui/use-leave-texts'
import type { createApiClient } from '@/lib/api/client'
import { useDraftScope } from '@/components/bots/draft/draft-scope'
import { useApiForm } from '@/lib/forms/use-api-form'

const EMPTY: OwnSource = { kind: LIBRARY_KIND.Feed, address: '', name: '', private: false }

type Api = ReturnType<typeof createApiClient>

/** The button that opens the form of a source of the user's own in a window, and the word that it was added once the window is closed. */
export function AddOwnSource({
  botId,
  api,
  onAdded
}: {
  botId: string
  api: Api
  onAdded: (list: BotSourceList) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources.add')
  const opener = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [added, setAdded] = useState<string | null>(null)

  return (
    <div className="grid gap-3">
      <Button
        ref={opener}
        type="button"
        variant="outline"
        onClick={() => {
          setAdded(null)
          setOpen(true)
        }}
      >
        {t('title')}
      </Button>
      <FormStatus text={added === null ? null : t('added', { name: added })} />
      {open && (
        <OwnSourceForm
          botId={botId}
          api={api}
          returnTo={opener}
          onClose={() => {
            setOpen(false)
          }}
          onAdded={(name, list) => {
            setOpen(false)
            setAdded(name)
            onAdded(list)
          }}
        />
      )}
    </div>
  )
}

/** A source of the user's own, added to the bot and to the library: private, or shared without their name. */
function OwnSourceForm({
  botId,
  api,
  returnTo,
  onClose,
  onAdded
}: {
  botId: string
  api: Api
  returnTo: RefObject<HTMLElement | null>
  onClose: () => void
  onAdded: (name: string, list: BotSourceList) => void
}): JSX.Element {
  const t = useTranslations('Bots.sources.add')
  const leave = useLeaveTexts()
  const privateId = useId()
  const [source, setSource] = useState<OwnSource>(EMPTY)
  const inDraft = useDraftScope().view === 'draft'

  const form = useApiForm({
    schema: ownSourceSchema,
    send: (body) =>
      inDraft
        ? api.POST('/bots/{botId}/draft/sources', { params: { path: { botId } }, body })
        : api.POST('/bots/{botId}/sources', { params: { path: { botId } }, body }),
    onSuccess: (body, list) => {
      onAdded(body.name, list)
    }
  })
  const change = (changed: Partial<OwnSource>): void => {
    setSource({ ...source, ...changed })
  }
  const dirty = source.address !== '' || source.name !== '' || source.private || source.kind !== EMPTY.kind

  return (
    <Modal title={t('title')} closeLabel={t('close')} dirty={dirty} leave={leave} returnTo={returnTo} onClose={onClose}>
      <p className="text-sm text-muted-foreground">{t('lead')}</p>
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          void form.run(source)
        }}
      >
        <SelectField
          name="kind"
          label={t('kind')}
          hint={t(`kindHint.${source.kind}`)}
          value={source.kind}
          onChange={(event) => {
            change({ kind: event.target.value as OwnSource['kind'] })
          }}
        >
          <option value={LIBRARY_KIND.Feed}>{t('feed')}</option>
          <option value={LIBRARY_KIND.Outlet}>{t('site')}</option>
        </SelectField>
        <TextField
          name="address"
          label={t(`address.${source.kind}`)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={source.address}
          error={form.invalid.includes('address') ? t(`addressError.${source.kind}`) : undefined}
          onChange={(event) => {
            change({ address: event.target.value })
          }}
        />
        <TextField
          name="name"
          label={t('name')}
          value={source.name}
          error={form.invalid.includes('name') ? t('nameError') : undefined}
          onChange={(event) => {
            change({ name: event.target.value })
          }}
        />
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1">
          <Checkbox
            id={privateId}
            checked={source.private}
            aria-describedby={`${privateId}-hint`}
            onCheckedChange={(checked) => {
              change({ private: checked === true })
            }}
          />
          <Label htmlFor={privateId}>{t('private')}</Label>
          <p id={`${privateId}-hint`} className="col-start-2 text-sm text-muted-foreground">
            {t('privateHint')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={form.pending} label={t('submit')} pendingLabel={t('adding')} />
          <ModalCancel>{t('cancel')}</ModalCancel>
        </div>
        <FormFailure failure={form.failure} />
      </form>
    </Modal>
  )
}
