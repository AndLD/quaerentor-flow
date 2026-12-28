import { INVITATION_DAYS } from '@quaerentor/contracts'
import { GUEST_ACCESS, type GuestAccess } from '../../bot-access/index.js'
import type { EmailLanguage } from '../../notifications/index.js'

/** What the email of an invitation says, in each language of the emails: no free text of anyone's but the names of the owner and of the bot. */
interface Words {
  /** The title and the subject's end: an invitation to a shared bot. */
  readonly invites: (owner: string, bot: string, access: GuestAccess) => string
  /** The title of the offer of the bot itself (task 22.6), and what it says: no secret goes with the bot, and the person owns it once they accept. */
  readonly handsTitle: string
  readonly hands: (owner: string, bot: string) => string
  readonly handsKeeps: string
  readonly days: string
  readonly account: string
  readonly open: string
  readonly ignore: string
}

const access = (viewer: string, editor: string, manager: string) => (kind: GuestAccess) =>
  kind === GUEST_ACCESS.Manager ? manager : kind === GUEST_ACCESS.Editor ? editor : viewer

const EN = access('to see it', 'to edit it', 'to manage it')
const UK = access('щоб бачити його', 'щоб змінювати його', 'щоб керувати ним')
const RU = access('чтобы видеть его', 'чтобы менять его', 'чтобы управлять им')
const FR = access('pour le consulter', 'pour le modifier', 'pour le gérer')
const DE = access('um ihn zu sehen', 'um ihn zu bearbeiten', 'um ihn zu verwalten')
const PL = access('aby go widzieć', 'aby go edytować', 'aby nim zarządzać')

/** The words of every language. The French, German and Polish are those of the website's sharing texts. */
export const INVITATION_WORDS: Readonly<Record<EmailLanguage, Words>> = {
  en: {
    invites: (owner, bot, kind) => `${owner} invites you to the bot “${bot}” ${EN(kind)}.`,
    handsTitle: 'An offer to take over a bot',
    hands: (owner, bot) => `${owner} offers to hand the bot “${bot}” over to you, to be its owner.`,
    handsKeeps: 'No token and no key goes with it: the bot is paused until you give your own and resume it.',
    days: `The invitation waits for ${String(INVITATION_DAYS)} days.`,
    account: 'Open the link signed in to the account with this address; if you have none yet, sign up with it first.',
    open: 'Open the invitation',
    ignore: 'If you did not expect it, ignore this email: nothing changes until you accept.'
  },
  uk: {
    invites: (owner, bot, kind) => `${owner} запрошує вас до бота «${bot}», ${UK(kind)}.`,
    handsTitle: 'Пропозиція прийняти бота',
    hands: (owner, bot) => `${owner} пропонує передати вам бота «${bot}», щоб ви стали його власником.`,
    handsKeeps:
      'Жодні токен чи ключ не передаються з ним: бот буде призупинено, доки ви не додасте свої й не відновите його.',
    days: `Запрошення чекає ${String(INVITATION_DAYS)} днів.`,
    account:
      'Відкрийте посилання, увійшовши в обліковий запис із цією адресою; якщо його ще немає, спершу зареєструйтеся з нею.',
    open: 'Відкрити запрошення',
    ignore: 'Якщо ви цього не чекали, просто проігноруйте лист: нічого не зміниться, доки ви не приймете запрошення.'
  },
  ru: {
    invites: (owner, bot, kind) => `${owner} приглашает вас в бота «${bot}», ${RU(kind)}.`,
    handsTitle: 'Предложение принять бота',
    hands: (owner, bot) => `${owner} предлагает передать вам бота «${bot}», чтобы вы стали его владельцем.`,
    handsKeeps:
      'Ни токен, ни ключ с ним не передаются: бот будет приостановлен, пока вы не добавите свои и не возобновите его.',
    days: `Приглашение ждёт ${String(INVITATION_DAYS)} дней.`,
    account: 'Откройте ссылку, войдя в аккаунт с этим адресом; если его ещё нет, сначала зарегистрируйтесь с ним.',
    open: 'Открыть приглашение',
    ignore: 'Если вы этого не ждали, просто проигнорируйте письмо: ничего не изменится, пока вы не примете приглашение.'
  },
  fr: {
    invites: (owner, bot, kind) => `${owner} vous invite sur le bot «\u202f${bot}\u202f», ${FR(kind)}.`,
    handsTitle: 'Une offre de reprendre un bot',
    hands: (owner, bot) =>
      `${owner} vous propose de vous céder le bot «\u202f${bot}\u202f», pour en être le propriétaire.`,
    handsKeeps:
      'Aucun jeton ni aucune clé ne suit\u202f: le bot est mis en pause jusqu’à ce que vous ajoutiez les vôtres et le repreniez.',
    days: `L’invitation reste ouverte ${String(INVITATION_DAYS)} jours.`,
    account:
      'Ouvrez le lien connecté au compte qui porte cette adresse\u202f; si vous n’en avez pas encore, inscrivez-vous d’abord avec elle.',
    open: 'Ouvrir l’invitation',
    ignore: 'Si vous ne l’attendiez pas, ignorez cet e-mail\u202f: rien ne change tant que vous n’acceptez pas.'
  },
  de: {
    invites: (owner, bot, kind) => `${owner} lädt Sie zum Bot „${bot}“ ein, ${DE(kind)}.`,
    handsTitle: 'Ein Angebot, einen Bot zu übernehmen',
    hands: (owner, bot) =>
      `${owner} bietet Ihnen an, den Bot „${bot}“ an Sie zu übergeben, damit Sie sein Eigentümer werden.`,
    handsKeeps:
      'Kein Token und kein Schlüssel wird mitgegeben: Der Bot ist pausiert, bis Sie Ihre eigenen angeben und ihn fortsetzen.',
    days: `Die Einladung gilt ${String(INVITATION_DAYS)} Tage.`,
    account:
      'Öffnen Sie den Link, angemeldet mit dem Konto dieser Adresse; haben Sie noch keines, registrieren Sie sich zuerst damit.',
    open: 'Die Einladung öffnen',
    ignore: 'Wenn Sie sie nicht erwartet haben, ignorieren Sie diese E-Mail: Nichts ändert sich, bis Sie annehmen.'
  },
  pl: {
    invites: (owner, bot, kind) => `${owner} zaprasza Cię do bota „${bot}”, ${PL(kind)}.`,
    handsTitle: 'Propozycja przejęcia bota',
    hands: (owner, bot) => `${owner} proponuje przekazać Ci bota „${bot}”, abyś został jego właścicielem.`,
    handsKeeps:
      'Nie przechodzi z nim żaden token ani klucz: bot jest wstrzymany, dopóki nie podasz własnych i go nie wznowisz.',
    days: `Zaproszenie czeka ${String(INVITATION_DAYS)} dni.`,
    account:
      'Otwórz link, zalogowany na konto z tym adresem; jeśli jeszcze go nie masz, najpierw zarejestruj się z nim.',
    open: 'Otwórz zaproszenie',
    ignore: 'Jeśli się tego nie spodziewasz, zignoruj tę wiadomość: nic się nie zmieni, dopóki nie przyjmiesz.'
  }
}
