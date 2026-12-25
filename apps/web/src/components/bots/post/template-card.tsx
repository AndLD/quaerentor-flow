import { type BotLanguage, MEDIA_KIND, TEMPLATE_PLACEHOLDER } from '@quaerentor/contracts'
import { useChannelName } from '@/lib/bots/use-channel-name'
import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { SelectField } from '@/components/account/select-field'
import { TextField } from '@/components/account/text-field'
import { EmojiField } from '@/components/bots/emoji-field'
import { LanguageHint, useLanguageCaution } from '@/components/bots/language-caution'
import { SettingsCard } from '@/components/settings/settings-card'
import {
  type DestinationDraft,
  type LinkedDraft,
  TEMPLATE_LINES,
  type TemplateDraft,
  type TemplateLineName
} from '@/lib/bots/post-draft'
import { templateField } from '@/lib/bots/post-problems'
import { FooterFields } from './footer-fields'
import { LineFields } from './line-fields'
import { PlaceholderHelp } from './placeholder-help'
import type { PostErrorOf } from './use-post-text'

/** What an item's line may link: its title or its source, or nothing. */
const LINKED: readonly LinkedDraft[] = ['', TEMPLATE_PLACEHOLDER.Title, TEMPLATE_PLACEHOLDER.Source]

/** The template of a destination, line by line in the order of a post. */
export function TemplateCard({
  destination: { id, channel, template },
  language,
  errorOf,
  onChange
}: {
  destination: DestinationDraft
  language: BotLanguage
  errorOf: PostErrorOf
  onChange: (template: TemplateDraft) => void
}): JSX.Element {
  const t = useTranslations('Bots.post')
  const nameOf = useChannelName()
  const cautionOf = useLanguageCaution(language)
  const fieldOf = (line: string, field: string): string => templateField(id, line, field)
  const change = (part: Partial<TemplateDraft>): void => {
    onChange({ ...template, ...part })
  }
  const lineOf = (name: TemplateLineName): JSX.Element => (
    <LineFields
      key={name}
      title={t(`line.${name}`)}
      kind={name}
      line={template[name]}
      error={errorOf(fieldOf(name, 'text'))}
      caution={cautionOf(template[name].text)}
      onChange={(line) => {
        change({ [name]: line })
      }}
    />
  )
  const { item } = template
  return (
    <SettingsCard selectable title={t('template', { channel: nameOf(channel) })} lead={t('templateLead')}>
      <LanguageHint language={language} />
      <PlaceholderHelp />
      {TEMPLATE_LINES.map(lineOf)}
      <LineFields
        title={t('line.item')}
        kind="item"
        line={item}
        error={errorOf(fieldOf('item', 'text'))}
        caution={cautionOf(item.text)}
        onChange={(line) => {
          change({ item: line })
        }}
      >
        <SelectField
          name="linked"
          label={t('linked')}
          value={item.linked}
          error={errorOf(fieldOf('item', 'linked'))}
          onChange={(event) => {
            change({ item: { ...item, linked: event.target.value as LinkedDraft } })
          }}
        >
          {LINKED.map((linked) => (
            <option key={linked} value={linked}>
              {t(`links.${linked === '' ? 'none' : linked}`)}
            </option>
          ))}
        </SelectField>
        <EmojiField
          name="emoji"
          label={t('emoji')}
          hint={t('emojiHint')}
          value={item.emoji}
          onChange={(emoji) => {
            change({ item: { ...item, emoji } })
          }}
        />
      </LineFields>
      <FooterFields
        lines={template.footer}
        fieldOf={fieldOf}
        errorOf={errorOf}
        cautionOf={cautionOf}
        onChange={(footer) => {
          change({ footer })
        }}
      />
      <SelectField
        name="mediaKind"
        label={t('media')}
        value={template.mediaKind}
        onChange={(event) => {
          change({ mediaKind: event.target.value as TemplateDraft['mediaKind'] })
        }}
      >
        {(['', ...Object.values(MEDIA_KIND)] as const).map((kind) => (
          <option key={kind} value={kind}>
            {t(`mediaKinds.${kind === '' ? 'none' : kind}`)}
          </option>
        ))}
      </SelectField>
      {template.mediaKind !== '' && (
        <TextField
          name="mediaUrl"
          type="url"
          label={t('mediaUrl')}
          value={template.mediaUrl}
          error={errorOf(fieldOf('media', 'url'))}
          onChange={(event) => {
            change({ mediaUrl: event.target.value })
          }}
        />
      )}
    </SettingsCard>
  )
}
