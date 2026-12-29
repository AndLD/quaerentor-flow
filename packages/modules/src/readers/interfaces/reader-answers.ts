import type { AdminReader } from '@quaerentor/contracts'
import type { DirectoryPerson } from '../application/reader-directory.js'

/** A reader as the answers of the API give them: the labels and the account's id, with the email only where the directory kept it. */
export const readerOf = (person: DirectoryPerson): AdminReader => ({
  telegramId: person.telegramId,
  nickname: person.nickname ?? null,
  name: person.name,
  language: person.language,
  languageOfAccount: person.languageOfAccount,
  state: person.state,
  wantsBack: person.wantsBack,
  stoppedWhileRemoved: person.stoppedWhileRemoved,
  since: person.since.toISOString(),
  stateAt: person.stateAt === undefined ? null : person.stateAt.toISOString(),
  bots: person.bots.map(({ id, name, language }) => ({ id, name, language: language ?? null })),
  account: person.account === undefined ? null : { id: person.account.id, email: person.account.email ?? null }
})
