'use client'

import { botNameSchema } from '@quaerentor/contracts'
import { CheckIcon, PencilIcon } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { type JSX, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { Button } from '@/components/ui/button'
import { useRouter } from '@/i18n/navigation'
import { createApiClient } from '@/lib/api/client'
import { useApiForm } from '@/lib/forms/use-api-form'
import { cn } from '@/lib/utils'

/** The box of the title and of its field alike, so that the page does not move between the two. */
const TEXT_BOX =
  '-mx-2 border border-transparent px-2 py-0.5 text-2xl leading-8 font-semibold tracking-tight wrap-anywhere'

/**
 * The title of the bot's page, which is also where the bot is renamed (I-191): a pencil beside the name, seen when the pointer is over the title, always
 * on a screen with no hover and whenever the keyboard reaches it. The name becomes a field with a button that saves it; Enter saves too and Escape puts the
 * old name back. The field stays open while the name is refused or the request fails, with what was typed.
 */
export function BotTitle({ botId, name }: { botId: string; name: string }): JSX.Element {
  const t = useTranslations('Bots')
  const router = useRouter()
  const [api] = useState(() => createApiClient())
  const errorId = useId()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  // The name the API answered, shown until the page is read again with the same one
  const [seen, setSeen] = useState(name)
  const [renamed, setRenamed] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const pencil = useRef<HTMLButtonElement>(null)
  const closed = useRef(false)
  if (name !== seen) {
    setSeen(name)
    setRenamed(null)
  }
  const shown = renamed ?? name

  const form = useApiForm({
    schema: botNameSchema,
    send: (body) => api.PATCH('/bots/{botId}', { params: { path: { botId } }, body }),
    onSuccess: (body) => {
      setRenamed(body.name)
      close()
      router.refresh()
    }
  })

  function close(): void {
    closed.current = true
    setEditing(false)
  }

  // The field takes the focus with the name selected; the pencil takes it back when the field goes
  useEffect(() => {
    if (editing) {
      field.current?.focus()
      field.current?.select()
    } else if (closed.current) pencil.current?.focus()
  }, [editing])

  function open(): void {
    closed.current = false
    setDraft(shown)
    setEditing(true)
  }

  function save(): void {
    if (form.pending) return
    if (draft.trim() === shown) {
      close()
      return
    }
    void form.run({ name: draft })
  }

  function press(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      save()
    }
  }

  if (!editing) {
    return (
      <div className="group flex items-start gap-1">
        <h1 data-selectable className={cn(TEXT_BOX, 'min-w-0')}>
          {shown}
        </h1>
        <Button
          ref={pencil}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('rename.edit')}
          // Seen at rest where there is no hover to show it, and by the keyboard
          className="size-8 shrink-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100"
          onClick={open}
        >
          <PencilIcon aria-hidden />
        </Button>
      </div>
    )
  }

  const refused = form.invalid.includes('name')
  return (
    <div className="grid gap-1">
      <h1 className="sr-only">{shown}</h1>
      <form
        noValidate
        className="flex items-start gap-1"
        onSubmit={(event) => {
          event.preventDefault()
          save()
        }}
      >
        <textarea
          ref={field}
          rows={1}
          maxLength={100}
          value={draft}
          readOnly={form.pending}
          aria-label={t('rename.label')}
          aria-invalid={refused || undefined}
          aria-describedby={refused ? errorId : undefined}
          className={cn(
            TEXT_BOX,
            'field-sizing-content min-w-0 flex-1 resize-none rounded-md bg-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive',
            'border-border'
          )}
          onChange={(event) => {
            setDraft(event.target.value.replace(/\n/g, ' '))
          }}
          onKeyDown={press}
        />
        <Button
          type="submit"
          size="icon"
          className="size-8 shrink-0"
          disabled={form.pending}
          aria-label={form.pending ? t('rename.saving') : t('rename.save')}
        >
          <CheckIcon aria-hidden />
        </Button>
      </form>
      {refused && (
        <p id={errorId} data-selectable className="text-sm text-destructive">
          {t('nameError')}
        </p>
      )}
      <FormFailure failure={form.failure} />
    </div>
  )
}
