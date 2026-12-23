import { DEFAULT_PAGE } from '../../../shared/dictionary/schema.js'
import type { SearchRequest } from './search.js'

const q = encodeURIComponent

/** The dictionary routes, below the addon's backend path. Every value typed by a person is encoded. */
export const dictionaryPaths = {
  search: (request: SearchRequest, offset: number): string => `/dictionary/search?pair=${q(request.pair)}&lang=${q(request.lang)}&q=${q(request.q)}&offset=${offset}&limit=${DEFAULT_PAGE}`,
  word: (pair: string, id: string): string => `/dictionary/word?pair=${q(pair)}&id=${q(id)}`,
  falseFriends: (pair: string): string => `/dictionary/false-friends?pair=${q(pair)}`,
  sources: '/dictionary/sources',
  /** The state of the pack download of a pair (GET), and what a person asks of it (POST, the pair in the body). */
  pack: (pair: string): string => `/dictionary/pack?pair=${q(pair)}`,
  packAsk: '/dictionary/pack',
} as const
