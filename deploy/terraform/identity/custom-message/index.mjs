// The custom-message trigger of the user pool (record 0005): writes the email of a code in the language the person signed up in (Ukrainian, English or Russian), Ukrainian
// when it is another or none, German (task 26.3), but English for French and Polish until tasks 26.2 and 26.4 each write theirs in `TEXTS`. Cognito puts the code in the place of `codeParameter`.

const SERVICE = 'Quaerentor Flow'

const TEXTS = {
  uk: {
    confirm: {
      subject: `${SERVICE}: підтвердьте пошту`,
      message: (code) =>
        `Ваш код підтвердження: <b>${code}</b>. Якщо ви не реєструвалися, просто не зважайте на цей лист.`
    },
    reset: {
      subject: `${SERVICE}: новий пароль`,
      message: (code) =>
        `Ваш код для нового пароля: <b>${code}</b>. Якщо ви його не просили, просто не зважайте на цей лист.`
    },
    email: {
      subject: `${SERVICE}: підтвердьте нову пошту`,
      message: (code) =>
        `Ваш код для нової адреси: <b>${code}</b>. Якщо ви її не змінювали, просто не зважайте на цей лист.`
    }
  },
  en: {
    confirm: {
      subject: `${SERVICE}: confirm your email`,
      message: (code) => `Your confirmation code is <b>${code}</b>. If you did not sign up, ignore this email.`
    },
    reset: {
      subject: `${SERVICE}: a new password`,
      message: (code) => `Your code for a new password is <b>${code}</b>. If you did not ask for it, ignore this email.`
    },
    email: {
      subject: `${SERVICE}: confirm your new email`,
      message: (code) => `Your code for the new address is <b>${code}</b>. If you did not change it, ignore this email.`
    }
  },
  ru: {
    confirm: {
      subject: `${SERVICE}: подтвердите почту`,
      message: (code) =>
        `Ваш код подтверждения: <b>${code}</b>. Если вы не регистрировались, просто проигнорируйте это письмо.`
    },
    reset: {
      subject: `${SERVICE}: новый пароль`,
      message: (code) =>
        `Ваш код для нового пароля: <b>${code}</b>. Если вы его не запрашивали, просто проигнорируйте это письмо.`
    },
    email: {
      subject: `${SERVICE}: подтвердите новую почту`,
      message: (code) =>
        `Ваш код для нового адреса: <b>${code}</b>. Если вы его не меняли, просто проигнорируйте это письмо.`
    }
  },
  de: {
    confirm: {
      subject: `${SERVICE}: E-Mail-Adresse bestätigen`,
      message: (code) =>
        `Ihr Bestätigungscode lautet <b>${code}</b>. Wenn Sie sich nicht registriert haben, ignorieren Sie diese E-Mail einfach.`
    },
    reset: {
      subject: `${SERVICE}: ein neues Passwort`,
      message: (code) =>
        `Ihr Code für ein neues Passwort lautet <b>${code}</b>. Wenn Sie ihn nicht angefordert haben, ignorieren Sie diese E-Mail einfach.`
    },
    email: {
      subject: `${SERVICE}: neue E-Mail-Adresse bestätigen`,
      message: (code) =>
        `Ihr Code für die neue Adresse lautet <b>${code}</b>. Wenn Sie sie nicht geändert haben, ignorieren Sie diese E-Mail einfach.`
    }
  }
}

/** The languages of the website whose texts of the codes are not written yet: a person of one reads English, not Ukrainian. */
const LANGUAGES_IN_PREVIEW = ['fr', 'pl']

const TEXT_OF_TRIGGER = {
  CustomMessage_SignUp: 'confirm',
  CustomMessage_ResendCode: 'confirm',
  CustomMessage_ForgotPassword: 'reset',
  CustomMessage_UpdateUserAttribute: 'email',
  CustomMessage_VerifyUserAttribute: 'email'
}

/** Answers Cognito's event with the email of it; an event of another kind keeps Cognito's own words. */
export async function handler(event) {
  const text = TEXT_OF_TRIGGER[event.triggerSource]
  const locale = event.request.userAttributes.locale
  if (text !== undefined) {
    const { subject, message } = (TEXTS[locale] ?? (LANGUAGES_IN_PREVIEW.includes(locale) ? TEXTS.en : TEXTS.uk))[text]
    event.response.emailSubject = subject
    event.response.emailMessage = message(event.request.codeParameter)
  }
  return event
}
