/**
 * Which stored shard a record lives in. Cards and lesson records are spread over a fixed number of
 * shards by a stable hash of their id, the same function on the phone and on the hub, so one answer
 * rewrites one small value and no map from an item to its unit is ever needed. Changing `SHARD_COUNT` or
 * the hash moves every record: it is a storage migration, not a tweak.
 */
export const SHARD_COUNT = 32

/** The facets a card can be of: `<itemId>:<facet>`. The index of a facet is what a stored card writes. */
export const FACETS = ['recognise', 'produce', 'gender', 'plural', 'idiom-meaning'] as const
export type Facet = (typeof FACETS)[number]

export function isFacet(value: string): value is Facet {
  return FACETS.some((facet) => facet === value)
}

/**
 * FNV-1a (32 bit) over the UTF-16 code units of the id, then the murmur3 mixing steps (plain FNV's low
 * bits only see the low bits of each character), modulo the shard count.
 */
export function shardOf(id: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < id.length; i += 1) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193) >>> 0
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b) >>> 0
  hash = (hash ^ (hash >>> 13)) >>> 0
  return hash % SHARD_COUNT
}

/** The item a card belongs to; an id without a known facet is its own item. */
export function cardItemOf(cardId: string): string {
  const at = cardId.lastIndexOf(':')
  return at > 0 && isFacet(cardId.slice(at + 1)) ? cardId.slice(0, at) : cardId
}

/** Two digits, so the keys of a pair sort in shard order. */
export const shardName = (shard: number): string => String(shard).padStart(2, '0')
