'use client'

import {
  siteTestimonialsSchema,
  SITE_LANGUAGES,
  sitePhotoPathOf,
  LONGEST_SITE_LIST,
  type SiteTestimonial
} from '@quaerentor/contracts'
import { useTranslations } from 'next-intl'
import { type JSX, useState } from 'react'
import { FormFailure } from '@/components/account/form-failure'
import { SubmitButton } from '@/components/account/submit-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { LOCALE_NAMES } from '@/i18n/locales'
import { createApiClient } from '@/lib/api/client'
import { avatarImageOf, NotAnImage } from '@/lib/avatar/avatar-image'
import { failureOf, NETWORK_FAILURE } from '@/lib/forms/failure'
import { FAILURE_TEXT } from '@/lib/forms/failure-text'
import { withoutBlankRussian } from '@/lib/site/in-language'
import { moved } from './move'
import { useSiteSave } from './use-site-save'

const BLANK: SiteTestimonial = { name: { uk: '', en: '', ru: '' }, text: { uk: '', en: '', ru: '' }, photo: null }

/**
 * The testimonials of the landing page (task 14.10): the list an admin saved, or none while the content file's shows. A photo is chosen from the
 * device, made a small square JPEG there and kept by the API at once under a key that the testimonial then names; the key is saved with the list.
 */
export function TestimonialsEditor({ saved: stored }: { saved: readonly SiteTestimonial[] | null }): JSX.Element {
  const t = useTranslations('AdminWebsite.testimonials')
  const errors = useTranslations('Errors')
  const [api] = useState(() => createApiClient())
  const [list, setList] = useState<readonly SiteTestimonial[]>(stored ?? [])
  const [photoProblem, setPhotoProblem] = useState<string | null>(null)
  const { form, saved, edited } = useSiteSave(
    siteTestimonialsSchema,
    (client, body) => client.PUT('/admin/site-content/testimonials', { body }),
    ({ entries }) => {
      if (entries === null) setList([])
    }
  )
  const change = (next: readonly SiteTestimonial[]): void => {
    edited()
    setList(next)
  }
  const update = (index: number, entry: Partial<SiteTestimonial>): void => {
    // From the list as it is when this runs, not as it was when a photo's upload began: what was typed meanwhile stays
    edited()
    setList((before) => before.map((other, at) => (at === index ? { ...other, ...entry } : other)))
  }
  async function choose(index: number, file: File | undefined): Promise<void> {
    setPhotoProblem(null)
    if (file === undefined) return
    try {
      const { data, error } = await api.POST('/admin/site-content/photos', {
        body: { image: await avatarImageOf(file) }
      })
      if (data === undefined) setPhotoProblem(errors(FAILURE_TEXT[failureOf(error)]))
      else update(index, { photo: data.key })
    } catch (error) {
      setPhotoProblem(error instanceof NotAnImage ? t('notAnImage') : errors(FAILURE_TEXT[NETWORK_FAILURE]))
    }
  }
  return (
    <form
      noValidate
      aria-label={t('title')}
      data-testid="testimonials"
      className="grid gap-4 rounded-xl border bg-card p-4"
      onSubmit={(event) => {
        event.preventDefault()
        void form.run({
          entries: list.map((entry) => ({
            ...entry,
            name: withoutBlankRussian(entry.name),
            text: withoutBlankRussian(entry.text)
          }))
        })
      }}
    >
      <h2 className="text-lg font-semibold">{t('title')}</h2>
      <p className="text-muted-foreground">{stored === null ? t('leadShipped') : t('lead')}</p>
      {list.map((entry, index) => (
        <fieldset key={index} className="grid gap-2 rounded-lg border p-3">
          <legend className="px-1 text-sm font-medium">{t('number', { number: index + 1 })}</legend>
          {SITE_LANGUAGES.map((locale) => (
            <div key={locale} className="grid gap-2">
              <label className="grid gap-1 text-sm">
                <span>{t('name', { language: LOCALE_NAMES[locale] })}</span>
                <Input
                  name={`name-${String(index)}-${locale}`}
                  value={entry.name[locale] ?? ''}
                  onChange={(event) => {
                    update(index, { name: { ...entry.name, [locale]: event.target.value } })
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm">
                <span>{t('text', { language: LOCALE_NAMES[locale] })}</span>
                <Textarea
                  name={`text-${String(index)}-${locale}`}
                  value={entry.text[locale] ?? ''}
                  onChange={(event) => {
                    update(index, { text: { ...entry.text, [locale]: event.target.value } })
                  }}
                />
              </label>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {/* The photo is a picture of a person: the testimonial's text carries what it says, so it has no description of its own */}
            {entry.photo !== null && (
              // eslint-disable-next-line @next/next/no-img-element -- the API serves it, not the optimizer, which would keep a copy
              <img
                src={sitePhotoPathOf(entry.photo)}
                alt=""
                width={40}
                height={40}
                className="size-10 rounded-full object-cover"
              />
            )}
            <label className="grid gap-1 text-sm">
              <span>
                {entry.photo === null ? t('addPhoto', { number: index + 1 }) : t('changePhoto', { number: index + 1 })}
              </span>
              <Input
                type="file"
                accept="image/*"
                name={`photo-${String(index)}`}
                onChange={(event) => {
                  void choose(index, event.target.files?.[0])
                  event.target.value = ''
                }}
              />
            </label>
            {entry.photo !== null && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  update(index, { photo: null })
                }}
              >
                {t('removePhoto', { number: index + 1 })}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={index === 0}
              onClick={() => {
                change(moved(list, index, -1))
              }}
            >
              {t('up', { number: index + 1 })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={index === list.length - 1}
              onClick={() => {
                change(moved(list, index, 1))
              }}
            >
              {t('down', { number: index + 1 })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                change(list.filter((_other, at) => at !== index))
              }}
            >
              {t('remove', { number: index + 1 })}
            </Button>
          </div>
        </fieldset>
      ))}
      {photoProblem !== null && (
        <p role="alert" className="text-sm text-destructive">
          {photoProblem}
        </p>
      )}
      {form.invalid.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          {t('invalid')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={list.length >= LONGEST_SITE_LIST}
          onClick={() => {
            change([...list, BLANK])
          }}
        >
          {t('add')}
        </Button>
        <SubmitButton pending={form.pending} label={t('save')} pendingLabel={t('working')} />
        {stored !== null && (
          <Button
            type="button"
            variant="ghost"
            disabled={form.pending}
            onClick={() => {
              void form.run({ entries: null })
            }}
          >
            {t('restore')}
          </Button>
        )}
      </div>
      {saved && <p role="status">{t('saved')}</p>}
      <FormFailure failure={form.failure} />
    </form>
  )
}
