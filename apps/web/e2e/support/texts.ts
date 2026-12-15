import type { Language } from './account'

/** What each language's pages say, for the specs to look for. */
export const TEXTS = {
  uk: {
    email: 'Електронна пошта',
    password: 'Пароль',
    code: 'Код із листа',
    terms: 'Я приймаю умови користування та політику конфіденційності',
    signIn: 'Увійти',
    signUp: 'Створити обліковий запис',
    createLink: 'Створити',
    confirm: 'Підтвердити',
    resend: 'Надіслати новий код',
    resent: 'Новий код уже в дорозі.',
    sendCode: 'Надіслати код',
    change: 'Змінити пароль',
    forgot: 'Забули пароль?',
    signOut: 'Вийти',
    confirmedNotice: 'Пошту підтверджено.',
    changedNotice: 'Пароль змінено.',
    signInRefused: 'Неправильна пошта або пароль.',
    codeRefused: 'Код неправильний або застарів.',
    emailTaken: 'Обліковий запис із цією поштою вже є.',
    titles: {
      signIn: 'Вхід',
      signUp: 'Створення облікового запису',
      confirm: 'Підтвердьте пошту',
      reset: 'Скидання пароля',
      cabinet: 'Кабінет',
      admin: 'Адмін-панель'
    }
  },
  en: {
    email: 'Email',
    password: 'Password',
    code: 'Code from the email',
    terms: 'I accept the terms of use and the privacy policy',
    signIn: 'Sign in',
    signUp: 'Create an account',
    createLink: 'Create one',
    confirm: 'Confirm',
    resend: 'Send a new code',
    resent: 'A new code is on its way.',
    sendCode: 'Send the code',
    change: 'Change the password',
    forgot: 'Forgot your password?',
    signOut: 'Sign out',
    confirmedNotice: 'Your email is confirmed.',
    changedNotice: 'Your password is changed.',
    signInRefused: 'The email or the password is wrong.',
    codeRefused: 'The code is wrong or has expired.',
    emailTaken: 'An account with this email exists already.',
    titles: {
      signIn: 'Sign in',
      signUp: 'Create an account',
      confirm: 'Confirm your email',
      reset: 'Reset your password',
      cabinet: 'Cabinet',
      admin: 'Admin area'
    }
  }
} as const satisfies Record<Language, object>
