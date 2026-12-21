import type { Database } from '../../database/index.js'
import type { ChannelHolders } from '../application/channel-holders.js'
import { PrismaChannelHolders } from './prisma-channel-holders.js'

export const createChannelHolders = (database: Database): ChannelHolders => new PrismaChannelHolders(database)
