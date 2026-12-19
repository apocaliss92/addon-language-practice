import { useMemo, useRef } from 'react'
import { z } from 'zod'
import { useAuthHeaders, useHubUrl } from '@dominevo/viewer-kit'
import { CatalogSchema, ContentModuleSchema, ExerciseSchema, PlacementTestSchema, type Catalog, type ContentModule, type Exercise, type Language, type Level, type PlacementTest, type Topic } from '../shared/content-schema.js'
import { ProgressSchema, type Progress } from '../shared/progress.js'

/** The addon's own routes (`ctx.dataPlane.serve`, prefix `backend`), below the hub address. */
export const BACKEND_PATH = '/addon/language-practice/backend'

/** The hub answered, but not with a 2xx: `status` says which. A network failure is a plain thrown error. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
    this.name = 'ApiError'
  }
}

const ProgressAnswerSchema = z.object({ progress: ProgressSchema.nullable() })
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
  /** The module file as text (it is stored as it came, so it works offline) plus its parsed form. */
  module(id: string): Promise<{ readonly text: string; readonly module: ContentModule }>
  placement(id: string): Promise<{ readonly text: string; readonly test: PlacementTest }>
  progress(pair: string): Promise<Progress | null>
  saveProgress(progress: Progress): Promise<Progress | null>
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
    return {
      catalog: async () => CatalogSchema.parse(json(await request('/catalog'))),
      module: async (id) => {
        const text = await request(`/modules/${encodeURIComponent(id)}`)
        return { text, module: ContentModuleSchema.parse(json(text)) }
      },
      placement: async (id) => {
        const text = await request(`/placement/${encodeURIComponent(id)}`)
        return { text, test: PlacementTestSchema.parse(json(text)) }
      },
      progress: async (pair) => ProgressAnswerSchema.parse(json(await request(`/progress?pair=${encodeURIComponent(pair)}`))).progress,
      saveProgress: async (progress) =>
        ProgressAnswerSchema.parse(json(await request('/progress', { method: 'PUT', body: JSON.stringify(progress) }))).progress,
      extraLesson: async (input) => ExtraAnswerSchema.parse(json(await request('/extra-lesson', { method: 'POST', body: JSON.stringify(input) }))),
    }
  }, [])
}

export type { Exercise }
