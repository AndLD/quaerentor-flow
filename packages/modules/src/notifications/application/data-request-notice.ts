import { DATA_REQUEST_REASON, type DataRequestReason } from '@quaerentor/contracts'
import type { NoticeParams } from '@quaerentor/kernel'
import type { EmailLanguage } from './email-titles.js'

/** Why a guard of the service stopped a data request, in words, in each language of the emails (I-172): the website's bell has the same words. */
const WRITTEN_REASON_WORDS: Readonly<Record<'uk' | 'ru' | 'en', Readonly<Record<DataRequestReason, string>>>> = {
  uk: {
    [DATA_REQUEST_REASON.NotHttps]: 'адреса не HTTPS',
    [DATA_REQUEST_REASON.ForbiddenAddress]: 'адреса приватна або зарезервована',
    [DATA_REQUEST_REASON.BlockedDomain]: 'домен заблоковано',
    [DATA_REQUEST_REASON.Timeout]: 'тривало довше за 10 секунд',
    [DATA_REQUEST_REASON.TooLarge]: 'відповідь завелика',
    [DATA_REQUEST_REASON.TooManyRedirects]: 'забагато переадресацій',
    [DATA_REQUEST_REASON.Status]: 'відповів помилкою',
    [DATA_REQUEST_REASON.NoAnswer]: 'немає придатної відповіді'
  },
  ru: {
    [DATA_REQUEST_REASON.NotHttps]: 'адрес не HTTPS',
    [DATA_REQUEST_REASON.ForbiddenAddress]: 'адрес частный или зарезервирован',
    [DATA_REQUEST_REASON.BlockedDomain]: 'домен заблокирован',
    [DATA_REQUEST_REASON.Timeout]: 'длилось дольше 10 секунд',
    [DATA_REQUEST_REASON.TooLarge]: 'ответ слишком велик',
    [DATA_REQUEST_REASON.TooManyRedirects]: 'слишком много перенаправлений',
    [DATA_REQUEST_REASON.Status]: 'ответил ошибкой',
    [DATA_REQUEST_REASON.NoAnswer]: 'нет пригодного ответа'
  },
  en: {
    [DATA_REQUEST_REASON.NotHttps]: 'the address is not HTTPS',
    [DATA_REQUEST_REASON.ForbiddenAddress]: 'the address is private or reserved',
    [DATA_REQUEST_REASON.BlockedDomain]: 'the domain is blocked',
    [DATA_REQUEST_REASON.Timeout]: 'took longer than 10 seconds',
    [DATA_REQUEST_REASON.TooLarge]: 'the answer is too large',
    [DATA_REQUEST_REASON.TooManyRedirects]: 'too many redirects',
    [DATA_REQUEST_REASON.Status]: 'answered with an error',
    [DATA_REQUEST_REASON.NoAnswer]: 'no usable answer'
  }
}

/** Why a data request was stopped, in German (task 26.3): the website's bell has the same words. */
const GERMAN_REASON_WORDS: Readonly<Record<DataRequestReason, string>> = {
  [DATA_REQUEST_REASON.NotHttps]: 'die Adresse ist nicht HTTPS',
  [DATA_REQUEST_REASON.ForbiddenAddress]: 'die Adresse ist privat oder reserviert',
  [DATA_REQUEST_REASON.BlockedDomain]: 'die Domain ist gesperrt',
  [DATA_REQUEST_REASON.Timeout]: 'dauerte länger als 10 Sekunden',
  [DATA_REQUEST_REASON.TooLarge]: 'die Antwort ist zu groß',
  [DATA_REQUEST_REASON.TooManyRedirects]: 'zu viele Weiterleitungen',
  [DATA_REQUEST_REASON.Status]: 'mit einem Fehler geantwortet',
  [DATA_REQUEST_REASON.NoAnswer]: 'keine brauchbare Antwort'
}

/** Why a guard stopped a data request, in French (task 26.2): the website's bell has the same words. */
const FRENCH_REASON_WORDS: Readonly<Record<DataRequestReason, string>> = {
  [DATA_REQUEST_REASON.NotHttps]: 'l’adresse n’est pas en HTTPS',
  [DATA_REQUEST_REASON.ForbiddenAddress]: 'l’adresse est privée ou réservée',
  [DATA_REQUEST_REASON.BlockedDomain]: 'le domaine est bloqué',
  [DATA_REQUEST_REASON.Timeout]: 'a duré plus de 10 secondes',
  [DATA_REQUEST_REASON.TooLarge]: 'la réponse est trop volumineuse',
  [DATA_REQUEST_REASON.TooManyRedirects]: 'trop de redirections',
  [DATA_REQUEST_REASON.Status]: 'a répondu par une erreur',
  [DATA_REQUEST_REASON.NoAnswer]: 'aucune réponse exploitable'
}

/** Why a guard of the service stopped a data request, in Polish (task 26.4): the website's bell has the same words. */
const POLISH_REASON_WORDS: Readonly<Record<DataRequestReason, string>> = {
  [DATA_REQUEST_REASON.NotHttps]: 'adres nie jest HTTPS',
  [DATA_REQUEST_REASON.ForbiddenAddress]: 'adres jest prywatny lub zarezerwowany',
  [DATA_REQUEST_REASON.BlockedDomain]: 'domena jest zablokowana',
  [DATA_REQUEST_REASON.Timeout]: 'trwało dłużej niż 10 sekund',
  [DATA_REQUEST_REASON.TooLarge]: 'odpowiedź jest za duża',
  [DATA_REQUEST_REASON.TooManyRedirects]: 'zbyt wiele przekierowań',
  [DATA_REQUEST_REASON.Status]: 'odpowiedział błędem',
  [DATA_REQUEST_REASON.NoAnswer]: 'brak użytecznej odpowiedzi'
}

/** Tasks 26.2 (fr), 26.3 (de) and 26.4 (pl) each write their own reasons and put them in a const of their own; until then a language says them in English. */
const REASON_WORDS: Readonly<Record<EmailLanguage, Readonly<Record<DataRequestReason, string>>>> = {
  ...WRITTEN_REASON_WORDS,
  fr: FRENCH_REASON_WORDS,
  // de
  de: GERMAN_REASON_WORDS,
  pl: POLISH_REASON_WORDS
}

const isReason = (value: unknown): value is DataRequestReason =>
  Object.values(DATA_REQUEST_REASON).some((reason) => reason === value)

/** The line that tells how many notices of a day the cap held back. */
function moreWords(lang: EmailLanguage, count: number, day: string): string {
  if (lang === 'de')
    return `${String(count)} weitere ${count === 1 ? 'Domain wurde' : 'Domains wurden'} am ${day} gesperrt`
  if (lang === 'fr') {
    const form = new Intl.PluralRules('fr').select(count)
    return `${String(count)} ${form === 'one' ? 'autre domaine a été bloqué' : 'autres domaines ont été bloqués'} le ${day}`
  }
  if (lang === 'pl') {
    const form = new Intl.PluralRules('pl').select(count)
    const domains = form === 'one' ? 'domenę' : form === 'few' ? 'domeny' : 'domen'
    return `Zablokowano jeszcze ${String(count)} ${domains} dnia ${day}`
  }
  if (lang !== 'uk' && lang !== 'ru') {
    // English, and the languages that say it in English until their own words are written (tasks 26.2 to 26.4)
    return `${String(count)} more ${count === 1 ? 'domain was' : 'domains were'} blocked on ${day}`
  }
  if (lang === 'ru') {
    const form = new Intl.PluralRules('ru').select(count)
    const domains = form === 'one' ? 'домен' : form === 'few' ? 'домена' : 'доменов'
    return `Ещё ${String(count)} ${domains} ${form === 'one' ? 'заблокирован' : 'заблокировано'} ${day}`
  }
  const form = new Intl.PluralRules('uk').select(count)
  const domains = form === 'one' ? 'домен' : form === 'few' ? 'домени' : 'доменів'
  return `Ще ${String(count)} ${domains} заблоковано ${day}`
}

/**
 * What the email of a blocked data request says under its title: the domain and why in words, or, once the notices of a day hit their cap, how
 * many more domains were blocked that day.
 */
export function dataRequestDetail(params: NoticeParams, lang: EmailLanguage): string[] {
  const { name, reason, more, day } = params
  if (typeof more === 'number' && typeof day === 'string') return [moreWords(lang, more, day)]
  return [String(name ?? ''), isReason(reason) ? REASON_WORDS[lang][reason] : String(reason ?? '')]
}
