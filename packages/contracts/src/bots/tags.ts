import { z } from 'zod'
import { MAX_TAG_LENGTH, MAX_TAGS_OF_A_BOT } from '@quaerentor/kernel/terms'

// The tags of a bot (task 25.1): short words that the bots library finds it by.

/** A tag: a letter or a digit first, then letters, digits, spaces, hyphens and underscores; no address, no mark that reads as one. */
const TAG = /^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u

/** What tells one tag from another: the same tag in another case is one tag. */
export const tagKeyOf = (tag: string): string => tag.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

export const tagSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(MAX_TAG_LENGTH, `must be at most ${String(MAX_TAG_LENGTH)} characters`)
  .regex(TAG, 'must be letters, digits, spaces, hyphens and underscores')

/** The tags of a bot, empty by default: at most `MAX_TAGS_OF_A_BOT`, and none twice in any case. */
export const tagsSchema = z
  .array(tagSchema)
  .max(MAX_TAGS_OF_A_BOT, `must hold at most ${String(MAX_TAGS_OF_A_BOT)} tags`)
  .superRefine((tags, context) => {
    const keys = tags.map(tagKeyOf)
    keys.forEach((key, index) => {
      if (keys.indexOf(key) !== index) {
        context.addIssue({ code: 'custom', path: [index], message: `repeats the tag "${String(tags[index])}"` })
      }
    })
  })
  .default([])
