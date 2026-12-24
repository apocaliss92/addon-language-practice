import { useMemo, useRef } from 'react'
import { z } from 'zod'
import { logger, useAuthHeaders, useHubUrl } from '@dominevo/viewer-kit'
import { CatalogSchema, ExerciseSchema, GrammarSpineSchema, IdiomDeckSchema, LevelIndexSchema, contentOrThrow, readContent, readPlacement, readUnit, type Catalog, type CatalogLevel, type Exercise, type GrammarSpine, type Language, type Level, type PlacementTest, type Topic } from '../shared/content-schema.js'
import { FalseFriendsReplySchema, SearchReplySchema, SourcesReplySchema, WordReplySchema, type FalseFriendEntry, type SearchReply, type SourcesReply, type WordReply } from '../shared/dictionary/schema.js'
import { PackStatusSchema, type PackAction, type PackStatus } from '../shared/dictionary/download.js'
import { dictionaryPaths } from './model/dictionary/paths.js'
import type { SearchRequest } from './model/dictionary/search.js'
import { readStory, readStoryIndex, type StoryFetchers } from './model/stories/fetch.js'
import type { LevelFetchers } from './model/level-loader.js'
import { loadIdMaps, pairsOfCatalog } from '../shared/id-maps.js'
import { PairSchema } from '../shared/progress.js'
import { readProgress } from '../shared/progress-read.js'
import { deviceTimeZone } from '../shared/time-zone.js'
import { AckSchema, type Ack, type ProgressOp } from '../shared/progress-ops.js'
import { AppNeedsUpdate, OpsRejected, type FetchedProgress } from '../shared/sync.js'

/** The addon's own routes (`ctx.dataPlane.serve`, prefix `backend`), below the hub address. */
export const BACKEND_PATH = '/addon/language-practice/backend'

/** The hub answered, but not with a 2xx: `status` says which. A network failure is a plain thrown error. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

// The document is read part by part: one part this build cannot read never hides the rest.
const ProgressAnswerSchema = z.object({ progress: z.unknown(), notModified: z.boolean() })
const ChoiceAnswerSchema = z.object({ pair: z.string().nullable() })
const AckAnswerSchema = z.object({ ack: AckSchema })
const ExtraAnswerSchema = z.union([
  z.object({ ok: z.literal(true), exercises: z.array(ExerciseSchema) }),
  z.object({ ok: z.literal(false), reason: z.enum(['no-model', 'failed', 'unreadable', 'empty']) }),
])
export type ExtraLessonAnswer = z.infer<typeof ExtraAnswerSchema>

export interface ExtraLessonInput {
  readonly from: Language
  readonly to: Language
  readonly level: Level
  readonly topic: Topic
}

export interface DictionaryApi {
  search(request: SearchRequest, offset: number): Promise<SearchReply>
  word(pair: string, id: string): Promise<WordReply>
  falseFriends(pair: string): Promise<readonly FalseFriendEntry[]>
  sources(): Promise<SourcesReply>
  /** The download of the packs of a pair, on the hub: its state, and a step a person asked for. */
  pack(pair: string): Promise<PackStatus>
  packAsk(pair: string, action: PackAction): Promise<PackStatus>
}

/** Everything the app asks of the hub. Each call throws on a network failure or a non-2xx answer. */
export interface LanguageApi {
  catalog(): Promise<Catalog>
  /** The three content requests, each by the name the catalog lists; `loadLevel` and `loadIdioms` (model/level-loader) cache them by hash. */
  readonly files: LevelFetchers
  /** The stories of a pair and each one of them. Only for a pair the catalog lists some for. */
  readonly stories: StoryFetchers
  placement(pair: string): Promise<PlacementTest>
  /** The grammar spine of a pair (the labels of its grammar points). Only for a pair the catalog lists one for: the hub answers 404 otherwise. */
  grammar(pair: string): Promise<GrammarSpine>
  /** The hub's document, or `notModified` when its revision is still `knownRev`. */
  progress(pair: string, knownRev: number): Promise<FetchedProgress>
  /** Sends a batch of operations. A batch the hub calls malformed throws `OpsRejected`. */
  sendOps(pair: string, ops: readonly ProgressOp[]): Promise<Ack>
  extraLesson(input: ExtraLessonInput): Promise<ExtraLessonAnswer>
  /** The pair the person chose last, kept on the hub so it follows them to a new phone or browser; null when none is kept. */
  choice(): Promise<string | null>
  chooseOnHub(pair: string): Promise<void>
  /** The dictionary (`dictionary/*`): every answer is read by the shared schema, so a hub that answers something else is a failure, never a half-drawn page. */
  readonly dictionary: DictionaryApi
}

/**
 * The hub client. The hub address comes from the kit (`useHubUrl`: the hub the viewer is connected to) and
 * the credential from `useAuthHeaders`; `fetch` is the runtime's own, not a host module. The functions keep
 * their identity across renders (the kit hands out a new header function each time), so an effect can
 * depend on the client.
 */
export function useLanguageApi(): LanguageApi {
  const hubUrl = useHubUrl()
  const authHeaders = useAuthHeaders()
  const latest = useRef({ hubUrl, authHeaders })
  latest.current = { hubUrl, authHeaders }

  return useMemo<LanguageApi>(() => {
    async function request(path: string, init?: { readonly method: string; readonly body: string }): Promise<string> {
      const url = latest.current.hubUrl(`${BACKEND_PATH}${path}`)
      const headers = latest.current.authHeaders(url)
      const response = await fetch(url, {
        ...(init ?? {}),
        headers: { ...(headers ?? {}), ...(init === undefined ? {} : { 'content-type': 'application/json' }) },
      })
      const text = await response.text()
      if (!response.ok) throw new ApiError(response.status, `${path} answered ${response.status}`)
      return text
    }
    const json = (text: string): unknown => JSON.parse(text)
    const levelPath = (entry: CatalogLevel): string => `${encodeURIComponent(entry.pair)}/${entry.level.toLowerCase()}`
    /** The hub refuses a document written by a newer app by name: that is "update the app", not a failure to retry. */
    async function requestProgress(path: string, init?: { readonly method: string; readonly body: string }): Promise<string> {
      try {
        return await request(path, init)
      } catch (error) {
        if (error instanceof ApiError && error.status === 409) throw new AppNeedsUpdate(error.message)
        throw error
      }
    }
    return {
      catalog: async () => {
        const raw = json(await request('/catalog'))
        const catalog = contentOrThrow(readContent(CatalogSchema, raw))
        // Progress written against older ids moves through the pair's map: it is part of the content, so it is read with it.
        const { failures } = await loadIdMaps(pairsOfCatalog(raw), async (path) => {
          const [pair] = path.split('/')
          try {
            // The hub answers an empty body for a pair with no renames; an older hub answered 404 for the same.
            const text = await request(`/idmap/${encodeURIComponent(pair ?? '')}`)
            return text === '' ? null : text
          } catch (error) {
            if (error instanceof ApiError && error.status === 404) return null
            throw error
          }
        })
        for (const failure of failures) logger.warn('language-practice', `the id map of ${failure.pair} cannot be used`, { error: failure.message })
        return catalog
      },
      files: {
        index: async (entry) => contentOrThrow(readContent(LevelIndexSchema, json(await request(`/level/${levelPath(entry)}`)))),
        unit: async (entry, unitId) => {
          const read = readUnit(json(await request(`/unit/${levelPath(entry)}/${encodeURIComponent(unitId)}`)))
          if (read.ok) for (const part of read.skipped) logger.warn('language-practice', `unit ${unitId}: skipped a ${part.kind} this app cannot play`, { lesson: part.lessonId, exercise: part.exerciseId, type: part.type })
          return contentOrThrow(read)
        },
        idioms: async (entry) => contentOrThrow(readContent(IdiomDeckSchema, json(await request(`/idioms/${levelPath(entry)}`)))),
      },
      stories: {
        storyIndex: async (pair) => readStoryIndex(json(await request(`/stories/${encodeURIComponent(pair)}`))),
        story: async (pair, id) => readStory(json(await request(`/story/${encodeURIComponent(pair)}/${encodeURIComponent(id)}`))),
      },
      placement: async (pair) => contentOrThrow(readPlacement(json(await request(`/placement/${encodeURIComponent(pair)}`)))),
      grammar: async (pair) => contentOrThrow(readContent(GrammarSpineSchema, json(await request(`/grammar/${encodeURIComponent(pair)}`)))),
      progress: async (pair, knownRev) => {
        const answer = ProgressAnswerSchema.parse(json(await requestProgress(`/progress?pair=${encodeURIComponent(pair)}&rev=${knownRev}`)))
        if (answer.notModified) return { progress: null, notModified: true }
        const read = answer.progress === null ? null : readProgress(answer.progress, pair, new Date(), deviceTimeZone())
        return { progress: read === null ? null : read.progress, notModified: false }
      },
      sendOps: async (pair, ops) => {
        try {
          return AckAnswerSchema.parse(json(await requestProgress(`/progress?pair=${encodeURIComponent(pair)}`, { method: 'POST', body: JSON.stringify({ ops }) }))).ack
        } catch (error) {
          if (error instanceof ApiError && error.status === 400) throw new OpsRejected(error.message)
          throw error
        }
      },
      choice: async () => {
        const { pair } = ChoiceAnswerSchema.parse(json(await request('/choice')))
        return pair !== null && PairSchema.safeParse(pair).success ? pair : null
      },
      chooseOnHub: async (pair) => {
        await request('/choice', { method: 'POST', body: JSON.stringify({ pair }) })
      },
      dictionary: {
        search: async (query, offset) => SearchReplySchema.parse(json(await request(dictionaryPaths.search(query, offset)))),
        word: async (pair, id) => WordReplySchema.parse(json(await request(dictionaryPaths.word(pair, id)))),
        falseFriends: async (pair) => FalseFriendsReplySchema.parse(json(await request(dictionaryPaths.falseFriends(pair)))).entries,
        sources: async () => SourcesReplySchema.parse(json(await request(dictionaryPaths.sources))),
        pack: async (pair) => PackStatusSchema.parse(json(await request(dictionaryPaths.pack(pair)))),
        packAsk: async (pair, action) => PackStatusSchema.parse(json(await request(dictionaryPaths.packAsk, { method: 'POST', body: JSON.stringify({ pair, action }) }))),
      },
      extraLesson: async (input) => ExtraAnswerSchema.parse(json(await request('/extra-lesson', { method: 'POST', body: JSON.stringify(input) }))),
    }
  }, [])
}

export type { Exercise }
