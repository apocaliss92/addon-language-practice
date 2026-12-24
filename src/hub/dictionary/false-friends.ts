/** The false friends of each pair that has a list. The files are ours (not from the free dictionary): `data/false-friends.<pair>.json`. */
import { FalseFriendsFileSchema, type FalseFriendsFile } from '../../shared/dictionary/schema.js'
import itDe from './data/false-friends.it-de.json' with { type: 'json' }

const RAW: Readonly<Record<string, unknown>> = { 'it-de': itDe }
const read = new Map<string, FalseFriendsFile | null>()

/** The list of a pair, or null when it has none or the file is not readable (the spec keeps it readable). */
export function falseFriendsOf(pair: string): FalseFriendsFile | null {
  const cached = read.get(pair)
  if (cached !== undefined) return cached
  const raw = RAW[pair]
  const parsed = raw === undefined ? null : FalseFriendsFileSchema.safeParse(raw)
  const value = parsed?.success === true && parsed.data.pair === pair ? parsed.data : null
  read.set(pair, value)
  return value
}

export const FALSE_FRIEND_PAIRS: readonly string[] = Object.keys(RAW)
