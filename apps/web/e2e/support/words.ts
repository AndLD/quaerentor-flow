import { messages } from '../../src/i18n/messages'
import type { AccountLanguage } from './account'

/**
 * The words of the website that the specs look for in every language of an account, read from the messages themselves, so that a language added to the
 * website needs no table here. The specs of Ukrainian and English that keep their own tables (`texts.ts`) say the same words.
 */
export interface Words {
  readonly menu: string
  readonly close: string
  readonly account: string
  readonly signOut: string
  readonly run: string
  readonly bots: string
  readonly users: string
  readonly adminGroup: string
  readonly google: string
  readonly email: string
  readonly password: string
  readonly signIn: string
  readonly signInRefused: string
  readonly dismiss: string
  readonly cookies: {
    readonly region: string
    readonly analytics: string
    readonly save: string
    readonly support: string
  }
}

export const wordsOf = (language: AccountLanguage): Words => {
  const text = messages[language]
  return {
    menu: text.Common.menu,
    close: text.Common.close,
    account: text.Common.account,
    signOut: text.Common.signOut,
    run: text.Bots.control.run,
    bots: text.Cabinet.bots,
    users: text.Admin.users,
    adminGroup: text.Admin.groups.users,
    google: text.Google.continue,
    email: text.Fields.email.label,
    password: text.Fields.password.label,
    signIn: text.SignIn.submit,
    signInRefused: text.Errors.signInRefused,
    dismiss: text.Notifications.dismiss,
    cookies: {
      region: text.Cookies.title,
      analytics: text.Cookies.analytics.label,
      save: text.Cookies.save,
      support: text.Support.link
    }
  }
}

/** A word of the language that does not break, long enough to cross a phone's width when it is said four times, and short enough for the name of a bot to hold it so (100 letters): what the pass at phone width wraps. */
export const UNBROKEN: Readonly<Record<AccountLanguage, string>> = {
  uk: 'Надзвичайно',
  en: 'Extraordinarily',
  ru: 'Чрезвычайно',
  fr: 'Extraordinaire',
  de: 'Verkehrsplanung',
  pl: 'Nadzwyczajnie'
}
