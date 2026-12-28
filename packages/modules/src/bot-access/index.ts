export {
  actorOf,
  allows,
  BOT_ACCESS,
  BOT_NEED,
  GUEST_ACCESS,
  guestAccessOf,
  type BotAccess,
  type BotActing,
  type BotHolding,
  type BotNeed,
  type BotStanding,
  type GuestAccess
} from './domain/bot-access.js'
export {
  BOT_GIFTS,
  GIFT_KIND,
  MANAGER_ACT,
  MANAGER_NOTICES,
  noteGift,
  tellOwner,
  type BotGifting,
  type GiftKind,
  type ManagerAct,
  type ManagerNoticing
} from './domain/manager-acts.js'
export { BOT_PARAMETER, BotHolder, BotNeeds, neededOf, type BotRequest } from './interfaces/bot-needs.js'
