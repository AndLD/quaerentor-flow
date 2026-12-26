// The custom-message trigger of the user pool (record 0005): writes the email of a code in the language the person signed up in (Ukrainian, English or Russian), Ukrainian
// when it is another or none; French, German and Polish each have their own words (tasks 26.2, 26.3 and 26.4). Cognito puts the code in the place of `codeParameter`.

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
  fr: {
    confirm: {
      subject: `${SERVICE}\u202f: confirmez votre e-mail`,
      message: (code) =>
        `Votre code de confirmation est <b>${code}</b>. Si vous ne vous êtes pas inscrit, ignorez cet e-mail.`
    },
    reset: {
      subject: `${SERVICE}\u202f: un nouveau mot de passe`,
      message: (code) =>
        `Votre code pour un nouveau mot de passe est <b>${code}</b>. Si vous ne l’avez pas demandé, ignorez cet e-mail.`
    },
    email: {
      subject: `${SERVICE}\u202f: confirmez votre nouvel e-mail`,
      message: (code) =>
        `Votre code pour la nouvelle adresse est <b>${code}</b>. Si vous ne l’avez pas modifiée, ignorez cet e-mail.`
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
  },
  pl: {
    confirm: {
      subject: `${SERVICE}: potwierdź e-mail`,
      message: (code) =>
        `Twój kod potwierdzający: <b>${code}</b>. Jeśli to nie Ty zakładasz konto, zignoruj tę wiadomość.`
    },
    reset: {
      subject: `${SERVICE}: nowe hasło`,
      message: (code) =>
        `Twój kod do nowego hasła: <b>${code}</b>. Jeśli to nie Ty o niego prosisz, zignoruj tę wiadomość.`
    },
    email: {
      subject: `${SERVICE}: potwierdź nowy e-mail`,
      message: (code) =>
        `Twój kod dla nowego adresu: <b>${code}</b>. Jeśli to nie Ty zmieniasz adres, zignoruj tę wiadomość.`
    }
  }
}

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
    const { subject, message } = (TEXTS[locale] ?? TEXTS.uk)[text]
    event.response.emailSubject = subject
    event.response.emailMessage = message(event.request.codeParameter)
  }
  return event
}
