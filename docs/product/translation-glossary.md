[← Product specification](./README.md)

# Translation glossary

The service's words in its six languages, which every translation follows: French, German and Polish, and every text written after them. The [glossary](./glossary.md) says what
each concept is; this one says what each is called. A word of the table is used the same way everywhere (the messages, the documentation, the emails, the
notices, the replies of the Telegram bot and the posts' own service lines); where a language has a better word for a place, it is changed here first, in all
the places of the language, and said in the pull request. A text is **written for the service**, not word by word: the Ukrainian and English texts
say it first, and a translation says it the way a person of the language would.

## How each language speaks

| Language | Speaks to the reader | Quotation marks | Written with |
| -------- | -------------------- | --------------- | ------------ |
| Ukrainian (`uk`) | formally: «ви», «ваш» | «…» | the Ukrainian is the first version, as the law asks (the law on the state language); no other version is shorter |
| English (`en`) | one "you" | “…” | – |
| Russian (`ru`) | formally: «вы», «ваш» | «…» | no Ukrainian letter; not word by word from Ukrainian |
| French (`fr`) | formally: «vous», «votre» | « … » with a no-break space inside | a narrow no-break space (U+202F) before `;` `:` `?` `!` and a no-break space before `»`; `’` in words such as *l’exécution* |
| German (`de`) | formally: «Sie», «Ihr» | „…“ | every noun with a capital; compounds kept whole, so that the longest words are tried at 360 px |
| Polish (`pl`) | the second person singular, «Ty», «Twój», or no pronoun at all, in the imperative and in nouns | „…” | the forms of a number: one, few (2 to 4), many (5 and more) and the rest, in every text that counts; «Pan» and «Pani» are not used, since the service does not know the reader's gender; the owner or a person they trust reads the choice at the acceptance |

French and German address the reader as the Ukrainian and Russian do; Polish does not, for the reason in its row, and the change log of the language says whether it was changed.

## The words

A cell with `–` has no word of its own in that language (it is left out or said with another). The Ukrainian and Russian columns are what the website says now.

| Concept | `uk` | `en` | `ru` | `fr` | `de` | `pl` |
| ------- | ---- | ---- | ---- | ---- | ---- | ---- |
| bot | бот | bot | бот | bot | Bot | bot |
| post | допис | post | пост | publication | Beitrag | post |
| item (what a run found) | знахідка | item | находка | élément | Fund | znalezisko |
| search run | запуск | run | запуск | exécution | Lauf | uruchomienie |
| test run | пробний запуск | test run | пробный запуск | exécution d’essai | Testlauf | uruchomienie próbne |
| topic | тема | topic | тема | sujet | Thema | temat |
| source | джерело | source | источник | source | Quelle | źródło |
| outlet | видання | outlet | издание | média | Medium | wydawca |
| feed | стрічка | feed | лента | flux | Feed | kanał RSS |
| channel (Telegram) | канал | channel | канал | canal | Kanal | kanał |
| personal digest | особистий дайджест | personal digest | личный дайджест | résumé personnel | persönlicher Digest | osobiste podsumowanie |
| template | шаблон | template | шаблон | modèle | Vorlage | szablon |
| schedule | розклад | schedule | расписание | planification | Zeitplan | harmonogram |
| language check | перевірка мови | language check | проверка языка | contrôle de la langue | Sprachprüfung | kontrola języka |
| review before publishing | перевірка перед публікацією | review before publishing | проверка перед публикацией | relecture avant publication | Prüfung vor der Veröffentlichung | sprawdzenie przed publikacją |
| bots library | бібліотека ботів | bots library | библиотека ботов | bibliothèque de bots | Bot-Bibliothek | biblioteka botów |
| public bot | публічний бот | public bot | публичный бот | bot public | öffentlicher Bot | publiczny bot |
| copy (of a bot) | копія | copy | копия | copie | Kopie | kopia |
| tag | тег | tag | тег | étiquette | Tag | tag |
| like | вподобання | like | лайк | j’aime | Like | polubienie |
| cabinet | кабінет | cabinet | кабинет | espace personnel | persönlicher Bereich | panel użytkownika |
| admin area | адмінка | admin area | админка | espace d’administration | Admin-Bereich | panel administratora |
| account | обліковий запис | account | аккаунт | compte | Konto | konto |
| sign in | увійти | sign in | войти | se connecter | anmelden | zaloguj się |
| sign up | зареєструватися | sign up | зарегистрироваться | créer un compte | registrieren | zarejestruj się |
| plan | тариф | plan | тариф | formule | Tarif | plan |
| sales team (the plan «Contact sales») | відділ продажів: «Зв’язатися з відділом продажів» | sales: “Contact sales” | отдел продаж: «Связаться с отделом продаж» | l’équipe commerciale: « Contacter l’équipe commerciale » | Vertrieb: „Vertrieb kontaktieren“ | «Skontaktuj się z nami» (“contact us”, as a Polish website says it) |
| limit | ліміт | limit | лимит | limite | Limit | limit |
| key (of the search or the model) | ключ | key | ключ | clé | Schlüssel | klucz |
| notification | сповіщення | notification | уведомление | notification | Benachrichtigung | powiadomienie |
| legal page | юридична сторінка | legal page | юридическая страница | page juridique | Rechtstext | strona prawna |
| terms of use | умови користування | terms of use | условия использования | conditions d’utilisation | Nutzungsbedingungen | warunki korzystania |
| privacy policy | політика приватності | privacy policy | политика конфиденциальности | politique de confidentialité | Datenschutzerklärung | polityka prywatności |
| cookie notice | сповіщення про cookie | cookie notice | уведомление о cookie | information sur les cookies | Cookie-Hinweis | informacja o plikach cookie |
| maintenance | технічні роботи | maintenance | технические работы | maintenance | Wartungsarbeiten | prace serwisowe |

The proper names stay as they are in every language: Quaerentor Flow, Telegram, Gemini, Google News, Bing News, Umami, and the names of the buttons of Telegram itself where it
shows them in the person's own language.
