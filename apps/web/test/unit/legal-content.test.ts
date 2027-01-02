import { INCIDENT_RULES, LEGAL_DOCUMENT, LEGAL_DOCUMENTS, LEGAL_VERSIONS, REPORT_RULES } from '@quaerentor/contracts'
import { type Locale, WRITTEN_LOCALES } from '../../src/i18n/locales'
import { REPORT_IMAGE_SIDE } from '../../src/lib/avatar/avatar-image'
import { firstLegalView, legalContent, ownLegalContent, parseLegalContent } from '../../src/lib/legal/legal-content'

const textOf = (document: (typeof LEGAL_DOCUMENTS)[number], locale: (typeof WRITTEN_LOCALES)[number]): string =>
  JSON.stringify(legalContent(document, locale))

const WORDS = {
  uk: { switzerland: /Швейцарії/, paidProject: /платного проєкту/ },
  en: { switzerland: /Switzerland/, paidProject: /paid project/ },
  ru: { switzerland: /Швейцарии/, paidProject: /платного проекта/ },
  fr: { switzerland: /Suisse/, paidProject: /projet payant/ },
  de: { switzerland: /Schweiz/, paidProject: /bezahlten Projekts/ },
  pl: { switzerland: /Szwajcarii/, paidProject: /płatnego projektu/ }
} as const

const SHARING = {
  uk: [/запрошен/i, /гост/i, /передан/i, /менеджер/i],
  en: [/nvitation/i, /guest/i, /handed over/i, /manager/i],
  ru: [/приглашен/i, /гост/i, /передан/i, /менеджер/i],
  fr: [/invitation/i, /invité/i, /cédé/i, /gestionnaire/i],
  de: [/Einladung/i, /Gast|Gäste/i, /übergeben/i, /Manager/i],
  pl: [/zaproszeni/i, /gość|gości|gościa|goście/i, /przekazan/i, /menedżer/i]
} as const

/** What a manager gave to a bot is kept with who gave it, and the handover record names both accounts by id. */
const KEPT = {
  uk: [/хто його дав/, /колишній гість/, /за ідентифікаторами/],
  en: [/who gave it/, /a former guest/, /by their ids/],
  ru: [/кто его дал/, /бывший гость/, /по идентификаторам/],
  fr: [/qui l’a donné/, /ancien invité/, /par leurs identifiants/],
  de: [/wer ihn gegeben hat/, /ehemaliger Gast/, /mit ihren IDs/],
  pl: [/kto go dał/, /były gość/, /według identyfikatorów/]
} as const

/** The readers of a bot (27.6): the record that stays until it is deleted, the stop, the clean-up, the policy's address, and the cookie of the page. */
const READERS = {
  uk: [/Читачі:/, /доки його не видалять/, /«\/stop»/, /очищення/, /не ставить жодного кукі/],
  en: [/Readers:/, /until it is deleted/, /“\/stop”/, /clean-up/, /sets no cookie/],
  ru: [/Читатели:/, /пока её не удалят/, /«\/stop»/, /очистке/, /не ставит куки/],
  fr: [/Lecteurs :/, /jusqu’à ce qu’il soit supprimé/, /« \/stop »/, /nettoyage/, /ne dépose aucun cookie/],
  de: [/Leser:/, /bis er gelöscht wird/, /„\/stop“/, /Bereinigung/, /setzt kein Cookie/],
  pl: [/Czytelnicy:/, /dopóki nie zostanie usunięty/, /„\/stop”/, /czyszczenie/, /nie ustawia żadnego ciasteczka/]
} as const

/** What a bot's searches send out (I-242): the two news services, that no key, name, email or id goes, and where the servers are. */
const SEARCHES = {
  uk: { noIdentity: /ні імені, ні пошти, ні ідентифікатора/, servers: /сервери \(у Франкфурті, Німеччина\)/ },
  en: { noIdentity: /no name, email or id/, servers: /the servers \(in Frankfurt, Germany\)/ },
  ru: { noIdentity: /ни имени, ни почты, ни идентификатора/, servers: /серверы \(во Франкфурте, Германия\)/ },
  fr: { noIdentity: /ni nom, ni e-mail, ni identifiant/, servers: /les serveurs \(à Francfort, en Allemagne\)/ },
  de: { noIdentity: /kein Name, keine E-Mail, keine ID/, servers: /die Server \(in Frankfurt, Deutschland\)/ },
  pl: { noIdentity: /ani imienia, ani e-maila, ani identyfikatora/, servers: /serwery \(we Frankfurcie, w Niemczech\)/ }
} as const

describe('the texts of the legal pages', () => {
  it.each(LEGAL_DOCUMENTS.flatMap((document) => WRITTEN_LOCALES.map((locale) => [document, locale] as const)))(
    'the %s in %s has the version that the contracts name, so that a new text asks for a new acceptance',
    (document, locale) => {
      expect(legalContent(document, locale).version).toBe(LEGAL_VERSIONS[document])
    }
  )

  it.each(LEGAL_DOCUMENTS)(
    'the %s says the same in both languages: as many sections, paragraphs and items',
    (document) => {
      const shape = (locale: (typeof WRITTEN_LOCALES)[number]): number[][] =>
        legalContent(document, locale).sections.map(({ paragraphs = [], items = [] }) => [
          paragraphs.length,
          items.length
        ])
      expect(shape('uk')).toEqual(shape('en'))
    }
  )

  it.each(WRITTEN_LOCALES)(
    'the privacy policy in %s has as many sections, paragraphs and items as the English one, so that no language is left a line short',
    (locale) => {
      const shape = (of: (typeof WRITTEN_LOCALES)[number]): number[][] =>
        legalContent(LEGAL_DOCUMENT.Privacy, of).sections.map(({ paragraphs = [], items = [] }) => [
          paragraphs.length,
          items.length
        ])
      expect(shape(locale)).toEqual(shape('en'))
    }
  )

  it.each(WRITTEN_LOCALES)(
    'the privacy policy in %s names the invitations, the guests, the handover and the manager, with their 14 days and their 90',
    (locale) => {
      const privacy = textOf(LEGAL_DOCUMENT.Privacy, locale)
      for (const word of SHARING[locale]) expect(privacy).toMatch(word)
      expect(privacy).toContain('14')
      expect(privacy).toContain('90')
      expect(textOf(LEGAL_DOCUMENT.Terms, locale)).not.toMatch(SHARING[locale][0])
    }
  )

  it.each(WRITTEN_LOCALES)(
    'the privacy policy in %s says what a manager gave is kept with who gave it, and that a handover names both accounts by id',
    (locale) => {
      const privacy = textOf(LEGAL_DOCUMENT.Privacy, locale)
      for (const word of KEPT[locale]) expect(privacy).toMatch(word)
    }
  )

  it.each(WRITTEN_LOCALES)(
    'the privacy policy in %s tells of the readers of a bot: what is kept, that it stays until deleted, the stop and the clean-up, and the cookie of the page',
    (locale) => {
      const privacy = textOf(LEGAL_DOCUMENT.Privacy, locale)
      for (const word of READERS[locale]) expect(privacy).toMatch(word)
      expect(textOf(LEGAL_DOCUMENT.Terms, locale)).not.toMatch(READERS[locale][0])
    }
  )

  it.each(WRITTEN_LOCALES)(
    'the privacy policy in %s names Google News and Bing News with their hosts, what goes to them and what does not, and the hosting once for each provider',
    (locale) => {
      const privacy = textOf(LEGAL_DOCUMENT.Privacy, locale)
      for (const word of ['Google News', 'Bing News', 'news.google.com', 'www.bing.com', 'uk-UA']) {
        expect(privacy).toContain(word)
      }
      expect(privacy).toMatch(SEARCHES[locale].noIdentity)
      expect(privacy).toMatch(SEARCHES[locale].servers)
      // Each provider is named with all it does, and nothing twice
      for (const provider of ['Amazon Web Services', 'Neon', 'Oracle Cloud']) {
        expect(privacy.split(provider)).toHaveLength(2)
      }
      expect(textOf(LEGAL_DOCUMENT.Terms, locale)).not.toMatch(/bing/i)
      expect(textOf(LEGAL_DOCUMENT.Cookies, locale)).not.toMatch(/bing/i)
    }
  )

  it('holds the first version of each page as the contracts name it, with its moment of taking effect', () => {
    for (const document of LEGAL_DOCUMENTS) {
      for (const locale of WRITTEN_LOCALES) {
        expect(firstLegalView(document, locale)).toMatchObject({
          version: LEGAL_VERSIONS[document],
          effectiveAt: `${LEGAL_VERSIONS[document]}T00:00:00.000Z`
        })
      }
    }
  })

  it('refuses a text with no section or an empty word', () => {
    expect(() => parseLegalContent({ version: 'v', title: 't', lead: 'l', sections: [] })).toThrow()
    expect(() => parseLegalContent({ version: ' ', title: 't', lead: 'l', sections: [{ heading: 'h' }] })).toThrow()
  })

  it.each(WRITTEN_LOCALES)(
    'say, in %s, what the specification and the records hold: the 7 days, the test mode and the paid key',
    (locale) => {
      const terms = textOf(LEGAL_DOCUMENT.Terms, locale)
      const privacy = textOf(LEGAL_DOCUMENT.Privacy, locale)
      expect(privacy).toContain('7')
      expect(privacy).toContain('30')
      expect(terms).toMatch(/Gemini/)
      expect(terms).toMatch(WORDS[locale].switzerland)
      expect(terms).toMatch(WORDS[locale].paidProject)
      expect(privacy).toMatch(WORDS[locale].switzerland)
    }
  )

  it.each(WRITTEN_LOCALES)('never call themselves checked by a lawyer, in %s', (locale) => {
    for (const document of LEGAL_DOCUMENTS) {
      expect(textOf(document, locale)).not.toMatch(/reviewed by a lawyer|checked by a lawyer|перевірен\S* юрист/i)
    }
  })

  it.each(WRITTEN_LOCALES)(
    'hold no email, address or name of a person, in %s: those are the deployment’s',
    (locale) => {
      for (const document of LEGAL_DOCUMENTS) {
        expect(textOf(document, locale)).not.toMatch(/@\w|\bstreet\b|вул\./i)
      }
    }
  )
})

describe('the text that a language has of its own (26.5)', () => {
  it.each(LEGAL_DOCUMENTS)(
    'is the %s of Ukrainian, English and Russian, and of a new language only when it has written it',
    (document) => {
      for (const locale of ['uk', 'en', 'ru'] as const) {
        expect(ownLegalContent(document, locale)).toEqual(legalContent(document, locale))
      }
      for (const locale of ['fr', 'de', 'pl'] as const) {
        const own = ownLegalContent(document, locale)
        // A language that has not written the page shows the English text, which the editor does not take for its own
        if (own === undefined) expect(legalContent(document, locale)).toEqual(legalContent(document, 'en'))
        else expect(own).toEqual(legalContent(document, locale))
      }
    }
  )
})

describe('a language that is added later (26.1, 26.7)', () => {
  const later = 'xx' as Locale

  it.each(LEGAL_DOCUMENTS)(
    'has no text of its own in the %s until it writes one, and the page shows English',
    (document) => {
      expect(ownLegalContent(document, later)).toBeUndefined()
      expect(legalContent(document, later)).toEqual(legalContent(document, 'en'))
    }
  )
})

describe('what the privacy policy says of the support and of Sentry (18.9)', () => {
  const itemsOf = (locale: (typeof WRITTEN_LOCALES)[number]): string[] =>
    legalContent(LEGAL_DOCUMENT.Privacy, locale).sections.flatMap((section) => [
      ...(section.paragraphs ?? []),
      ...(section.items ?? [])
    ])
  const reportsItem = (locale: (typeof WRITTEN_LOCALES)[number]): string => {
    const found = itemsOf(locale).filter((item) => /JPEG/.test(item) && /\b800\b/.test(item))
    expect(found).toHaveLength(1)
    return found[0] ?? ''
  }

  it.each(WRITTEN_LOCALES)('gives, in %s, the limits that the code keeps for the reports', (locale) => {
    const item = reportsItem(locale)

    for (const number of [
      REPORT_RULES.picturesPerMessage,
      REPORT_RULES.reportsPerDay,
      REPORT_RULES.messagesPerDay,
      REPORT_IMAGE_SIDE
    ]) {
      expect(item).toMatch(new RegExp(`(?<!\\d)${String(number)}(?!\\d)`))
    }
  })

  it.each(WRITTEN_LOCALES)(
    'names Sentry in %s in two items: what goes to it, and what the browser' + '’s connection carries',
    (locale) => {
      expect(itemsOf(locale).filter((item) => item.startsWith('Sentry'))).toHaveLength(1)
      expect(itemsOf(locale).filter((item) => /Sentry/.test(item))).toHaveLength(2)
    }
  )

  const INCIDENT_ITEMS = {
    uk: 'Ідентифікатори вашого акаунта й вашого бота',
    en: 'The ids of your account and of your bot',
    ru: 'Идентификаторы вашего аккаунта и вашего бота',
    fr: 'Les identifiants de votre compte et de votre bot',
    de: 'Die Kennungen Ihres Kontos und Ihres Bots',
    pl: 'Identyfikatory Twojego konta i Twojego bota'
  } as const

  it.each(WRITTEN_LOCALES)(
    'says in %s how long the ids of an incident are kept: the days of the clean-up',
    (locale) => {
      const kept = itemsOf(locale).filter((item) => item.startsWith(INCIDENT_ITEMS[locale]))

      expect(kept).toHaveLength(1)
      expect(kept[0]).toMatch(new RegExp(`(?<!\\d)${String(INCIDENT_RULES.cleanupDays)}(?!\\d)`))
    }
  )

  it('writes the French of these items with the typography of French: a narrow no-break space before ; : ? ! and no-break spaces inside « »', () => {
    // The items of 18.9: the sign-in with Google, the reports, Sentry and the admins who read the reports, and how long the reports are kept
    const written = itemsOf('fr').filter((item) =>
      /^(Votre compte\s: l’e-mail|Sentry|Quand une page|Vos signalements|Les administrateurs du service qui peuvent lire|Les défaillances|Les identifiants de votre compte)/.test(
        item
      )
    )
    const wrong = written.filter((item) => / [;:?!]|« | »|[^\u202f\s(][;?!]/.test(item))

    expect(written).toHaveLength(8)
    expect(wrong).toEqual([])
    expect(written.filter((item) => /\p{L}'\p{L}/u.test(item))).toEqual([])
  })
})
