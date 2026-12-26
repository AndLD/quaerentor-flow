import { z } from 'zod'

// The tags the admins put on users (task 13.20): a title and a colour of a fixed list, several on a user. They are the admins' data about a
// person, so the user never reads them in the cabinet; they are in the export of the user's data and go with the erased account. They are not
// the tags of a bot (task 25.1).

/** The colours of a tag, each chosen by its name: the web gives each a fill and an ink that are readable in both themes. */
export const USER_TAG_COLOUR = {
  Red: 'red',
  Orange: 'orange',
  Amber: 'amber',
  Yellow: 'yellow',
  Lime: 'lime',
  Green: 'green',
  Emerald: 'emerald',
  Teal: 'teal',
  Cyan: 'cyan',
  Sky: 'sky',
  Blue: 'blue',
  Indigo: 'indigo',
  Violet: 'violet',
  Purple: 'purple',
  Fuchsia: 'fuchsia',
  Pink: 'pink',
  Rose: 'rose',
  Slate: 'slate'
} as const
export type UserTagColour = (typeof USER_TAG_COLOUR)[keyof typeof USER_TAG_COLOUR]

/** The colours in the order the pickers list them. */
export const USER_TAG_COLOURS: readonly UserTagColour[] = Object.values(USER_TAG_COLOUR)

/** The longest title of a tag. */
export const USER_TAG_TITLE_MAX = 40

/** The most tags a search of the users filters by. */
export const USER_TAGS_FILTER_MAX = 10

export const userTagColourSchema = z.enum(USER_TAG_COLOUR)

/** A tag as it stands on a user and in the list of the users. */
export const userTagSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  colour: userTagColourSchema
})

/**
 * A tag of the list, with how many users hold it, and in how many rules of the review before the bots library it stands (task 25.10): a tag that a
 * rule names cannot be deleted before it is taken out of the rule.
 */
export const userTagWithUsersSchema = userTagSchema.extend({
  users: z.number().int().nonnegative(),
  reviewRules: z.number().int().nonnegative()
})

/** The tags of the service, by title. */
export const userTagListSchema = z.object({ tags: z.array(userTagWithUsersSchema) })

/** A tag to keep: its title, which no other tag has in any case, and its colour. */
export const saveUserTagSchema = z.strictObject({
  title: z.string().trim().min(1).max(USER_TAG_TITLE_MAX),
  colour: userTagColourSchema
})

/** A tag that was deleted, and from how many users it was taken. */
export const userTagDeletedSchema = z.object({ deleted: z.literal(true), users: z.number().int().nonnegative() })

/** The tags a user holds, by title. */
export const userTagsOfUserSchema = z.object({ tags: z.array(userTagSchema) })

export type UserTag = z.infer<typeof userTagSchema>
export type UserTagWithUsers = z.infer<typeof userTagWithUsersSchema>
export type UserTagList = z.infer<typeof userTagListSchema>
export type SaveUserTag = z.infer<typeof saveUserTagSchema>
export type UserTagDeleted = z.infer<typeof userTagDeletedSchema>
export type UserTagsOfUser = z.infer<typeof userTagsOfUserSchema>
