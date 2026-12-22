import { useMemo, useRef } from 'react'
import { z } from 'zod'
import { useAuthHeaders, useHubUrl } from '@dominevo/viewer-kit'
import { CatalogSchema, ExerciseSchema, LevelIndexSchema, LevelContentSchema, PlacementTestSchema, UnitFileSchema, levelIdOf, type Catalog, type CatalogLevel, type Exercise, type Language, type LevelContent, type Level, type PlacementTest, type Topic } from '../shared/content-schema.js'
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

/** Everything the app asks of the hub. Each call throws on a network failure or a non-2xx answer. */
export interface LanguageApi {
  catalog(): Promise<Catalog>
  /**
   * One level as the screens read it: its index and every unit file, fetched by the name and hash the
   * catalog lists. `text` is what is stored on the phone, so the level works offline.
   */
  level(entry: CatalogLevel): Promise<{ readonly text: string; readonly level: LevelContent }>
  placement(pair: string): Promise<{ readonly text: string; readonly test: PlacementTest }>
  /** The hub's document, or `notModified` when its revision is still `knownRev`. */
  progress(pair: string, knownRev: number): Promise<FetchedProgress>
  /** Sends a batch of operations. A batch the hub calls malformed throws `OpsRejected`. */
  sendOps(pair: string, ops: readonly ProgressOp[]): Promise<Ack>
  extraLesson(input: ExtraLessonInput): Promise<ExtraLessonAnswer>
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
      catalog: async () => CatalogSchema.parse(json(await request('/catalog'))),
      level: async (entry) => {
        const base = `${encodeURIComponent(entry.pair)}/${entry.level.toLowerCase()}`
        const index = LevelIndexSchema.parse(json(await request(`/level/${base}`)))
        const units = []
        for (const unit of index.units) units.push(UnitFileSchema.parse(json(await request(`/unit/${base}/${encodeURIComponent(unit.id)}`))))
        const level = LevelContentSchema.parse({ id: levelIdOf(entry.pair, entry.level), from: entry.from, to: entry.to, level: entry.level, title: index.title, version: index.version, units })
        return { text: JSON.stringify(level), level }
      },
      placement: async (pair) => {
        const text = await request(`/placement/${encodeURIComponent(pair)}`)
        return { text, test: PlacementTestSchema.parse(json(text)) }
      },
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
      extraLesson: async (input) => ExtraAnswerSchema.parse(json(await request('/extra-lesson', { method: 'POST', body: JSON.stringify(input) }))),
    }
  }, [])
}

export type { Exercise }
