/**
 * The dictionary search of the app: when the hub is asked, what an empty answer means, and what the phone
 * can answer alone. Nothing here draws: the screen hands the typed text over and shows the state it gets.
 */
import type { Example, Gender, Language, LessonItem, Level } from '../../../shared/content-schema.js'
import { recogniseCard } from '../../../shared/id-maps.js'
import { foldWord } from '../../../shared/dictionary/fold.js'
import type { DictPos } from '../../../shared/dictionary/ids.js'
import { MAX_QUERY, type Match, type PackState, type SearchHit, type SearchReply } from '../../../shared/dictionary/schema.js'
import { liveWords } from '../../../shared/dictionary/review-words.js'
import type { Progress } from '../../../shared/progress.js'

/** The pause in the typing after which the hub is asked. */
export const SEARCH_DELAY_MS = 300

export interface SearchRequest {
  readonly pair: string
  /** The language the learner types in: one of the pair's two. */
  readonly lang: Language
  readonly q: string
}

export type SearchState =
  | { readonly kind: 'idle' }
  /** The typing has not paused yet, or the hub has not answered yet. */
  | { readonly kind: 'waiting'; readonly request: SearchRequest }
  | { readonly kind: 'answered'; readonly request: SearchRequest; readonly hits: readonly SearchHit[]; readonly nextOffset: number | null; readonly pack: PackState; readonly inflected: boolean; readonly more: 'idle' | 'loading' | 'failed' }
  /** The hub gave no answer to show: it did not answer (`unreachable`), or it refused the query (`refused`, its 400). The screen falls back on the words of the phone and says which. */
  | { readonly kind: 'failed'; readonly request: SearchRequest; readonly why: SearchFailure }

export type SearchFailure = 'unreachable' | 'refused'

/** What the field holds as a query: trimmed, cut at what the hub accepts, null when nothing was typed. */
export function normaliseQuery(text: string): string | null {
  const trimmed = text.trim().slice(0, MAX_QUERY).trim()
  return trimmed === '' ? null : trimmed
}

export interface SearchRunnerDeps<Timer> {
  readonly search: (request: SearchRequest, offset: number) => Promise<SearchReply>
  /** Whether a failed search is the hub refusing the query (its 400), which asking again cannot change. */
  readonly refused: (error: unknown) => boolean
  readonly delayMs: number
  readonly setTimer: (run: () => void, ms: number) => Timer
  readonly clearTimer: (timer: Timer) => void
  readonly publish: (state: SearchState) => void
}

export interface SearchRunner {
  /** The text or the language changed; null when the field is empty. */
  readonly ask: (request: SearchRequest | null) => void
  /** The next page of the answer on screen. */
  readonly more: () => void
  /** Ask again, at once, after a failure. */
  readonly retry: () => void
  /** The screen is gone: nothing is published any more. */
  readonly stop: () => void
}

const merged = (have: readonly SearchHit[], page: readonly SearchHit[]): readonly SearchHit[] => {
  const seen = new Set(have.map((hit) => hit.id))
  return [...have, ...page.filter((hit) => !seen.has(hit.id))]
}

/**
 * One search at a time. The hub is asked only after the typing paused (`delayMs`), never per keystroke, and
 * every question has a ticket: an answer, a page or a failure whose ticket is not the current one is
 * dropped, so a slow answer to an earlier text never replaces the answer to a later one.
 */
export function createSearchRunner<Timer>(deps: SearchRunnerDeps<Timer>): SearchRunner {
  let ticket = 0
  let timer: Timer | null = null
  let state: SearchState = { kind: 'idle' }
  const publish = (next: SearchState): void => {
    state = next
    deps.publish(next)
  }
  const cancel = (): void => {
    ticket += 1
    if (timer !== null) deps.clearTimer(timer)
    timer = null
  }
  const send = (request: SearchRequest, mine: number): void => {
    deps.search(request, 0).then(
      (reply) => {
        if (mine === ticket) publish({ kind: 'answered', request, hits: reply.hits, nextOffset: reply.nextOffset, pack: reply.pack, inflected: reply.inflected, more: 'idle' })
      },
      (error: unknown) => {
        if (mine === ticket) publish({ kind: 'failed', request, why: deps.refused(error) ? 'refused' : 'unreachable' })
      },
    )
  }
  return {
    ask: (request) => {
      cancel()
      if (request === null) return publish({ kind: 'idle' })
      const mine = ticket
      publish({ kind: 'waiting', request })
      timer = deps.setTimer(() => {
        timer = null
        send(request, mine)
      }, deps.delayMs)
    },
    more: () => {
      if (state.kind !== 'answered' || state.nextOffset === null || state.more === 'loading') return
      const shown = state
      const mine = ticket
      publish({ ...shown, more: 'loading' })
      deps.search(shown.request, shown.nextOffset ?? 0).then(
        (reply) => {
          if (mine === ticket) publish({ ...shown, hits: merged(shown.hits, reply.hits), nextOffset: reply.nextOffset, more: 'idle' })
        },
        () => {
          if (mine === ticket) publish({ ...shown, more: 'failed' })
        },
      )
    },
    retry: () => {
      if (state.kind !== 'failed' || state.why === 'refused') return
      const { request } = state
      cancel()
      publish({ kind: 'waiting', request })
      send(request, ticket)
    },
    stop: cancel,
  }
}

/**
 * Why a search found nothing. Only a dictionary that answered and knows inflected forms can say "no such
 * word": one that is not installed or cannot be read has searched our own words only, and one without
 * inflected forms (Italian, English) misses `vado` though `andare` is there.
 */
export type EmptyReason = 'no-word' | 'no-form' | 'pack-absent' | 'pack-damaged'

export function emptyReasonOf(pack: PackState, inflected: boolean): EmptyReason {
  if (pack === 'absent') return 'pack-absent'
  if (pack === 'damaged') return 'pack-damaged'
  return inflected ? 'no-word' : 'no-form'
}

/** A word of the lessons, as far as the dictionary needs it. */
export interface LessonWord {
  readonly id: string
  readonly term: string
  readonly meaning: string
  readonly pos: DictPos
  readonly gender: Gender | undefined
  readonly level: Level
  readonly examples?: readonly Example[]
}

/** What the dictionary needs of a lesson item. */
export function lessonWordOf(item: LessonItem): LessonWord {
  const noun = item.kind === 'word' && item.pos === 'noun' ? item : null
  return { id: item.id, term: item.term, meaning: item.meaning, pos: item.kind === 'phrase' ? 'phrase' : item.pos, gender: noun?.pluralOnly === true ? undefined : noun?.gender, level: item.level, examples: item.examples }
}

/** A word the phone holds: one of the downloaded lessons, or a dictionary word the learner put in review. */
export interface PhoneWord extends Omit<SearchHit, 'match'> {
  readonly examples: readonly Example[]
}

/** Every word the phone can answer about without the hub: the lessons' words first, then the dictionary words in review. */
export function phoneWords(lessons: readonly LessonWord[], progress: Progress | null, learned: Language): readonly PhoneWord[] {
  const seen = new Set<string>()
  const own = lessons.flatMap((word): PhoneWord[] => {
    if (seen.has(word.id)) return []
    seen.add(word.id)
    return [{ id: word.id, source: 'own', lang: learned, head: word.term, pos: word.pos, genders: word.gender === undefined ? [] : [word.gender], gloss: word.meaning, level: word.level, examples: word.examples ?? [] }]
  })
  const kept = Object.entries(progress === null ? {} : liveWords(progress.words)).map(([id, word]): PhoneWord => ({ id, source: 'wikdict', lang: learned, head: word.term, pos: word.pos ?? null, genders: word.gender === undefined ? [] : [word.gender], gloss: word.meaning, level: null, examples: [] }))
  return [...own, ...kept]
}

const RANK: Readonly<Record<Match, number>> = { exact: 0, accent: 1, form: 2, 'form-accent': 3, prefix: 4 }

function matchOf(texts: readonly string[], typed: string, folded: string): Match | null {
  if (texts.some((text) => text.toLowerCase() === typed)) return 'exact'
  const folds = texts.map(foldWord)
  if (folds.includes(folded)) return 'accent'
  return folds.some((fold) => fold.startsWith(folded)) ? 'prefix' : null
}

/**
 * The words of the phone that answer a query, the word itself first, then the ones that start with it. Typed
 * in the learned language it is looked for in the words; typed in the known language, in the words of each
 * meaning. The hits are the learned-language words either way, as the hub answers for our own items.
 */
export function searchPhone(words: readonly PhoneWord[], lang: Language, learned: Language, query: string): readonly SearchHit[] {
  const typed = query.trim().toLowerCase()
  const folded = foldWord(query)
  if (folded === '') return []
  const found = words.flatMap((word, index): { readonly hit: SearchHit; readonly index: number }[] => {
    const texts = lang === learned ? [word.head] : [word.gloss, ...word.gloss.split(/[\s,;/()]+/).filter((part) => part !== '')]
    const match = matchOf(texts, typed, folded)
    const { examples: _examples, ...hit } = word
    return match === null ? [] : [{ hit: { ...hit, match }, index }]
  })
  return found.toSorted((a, b) => RANK[a.hit.match] - RANK[b.hit.match] || a.index - b.index).map((f) => f.hit)
}

/** The words of the phone the learner has studied: the lessons' words that have a card, and the dictionary words in review. */
export function studiedWords(words: readonly PhoneWord[], progress: Progress): readonly PhoneWord[] {
  return words.filter((word) => word.source !== 'own' || progress.cards[recogniseCard(word.id)] !== undefined)
}
