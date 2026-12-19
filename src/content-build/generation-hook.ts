/**
 * THE HOOK FOR LATER LLM CONTENT GENERATION.
 *
 * Content is made at build time and fixed for the user. In v1 every module is authored by hand
 * (`source: "authored"`). When generation is wired, a `ContentGenerator` is handed the cells of the
 * variety matrix to fill (see `matrixGaps`) and returns a module that must then pass the same
 * schema and the same `buildCatalog` checks as an authored one: a generated module is validated,
 * never trusted. This file calls no model; `notConfiguredGenerator` is the default and refuses.
 *
 * Planned pipeline around this hook (not built): fill the matrix per cell with a rotation of
 * exercise types, draw a pool larger than what a lesson shows, drop near-duplicates by embedding
 * similarity, run a second pass that checks correctness and level, then write
 * `content/modules/<id>.json` with `source: "generated"`.
 */
import type { ContentModule, Language, Level, Skill, Topic } from '../shared/content-schema.js'

export interface GenerationCell {
  readonly skill: Skill
  readonly topic: Topic
  /** The grammar point to practise, in the known language. */
  readonly grammar: string
}

export interface GenerationRequest {
  readonly from: Language
  readonly to: Language
  readonly level: Level
  readonly cells: readonly GenerationCell[]
}

export interface ContentGenerator {
  generate(request: GenerationRequest): Promise<ContentModule>
}

export class GenerationNotConfiguredError extends Error {
  constructor() {
    super('LLM content generation is not wired: author the module by hand, or configure a ContentGenerator')
    this.name = 'GenerationNotConfiguredError'
  }
}

export const notConfiguredGenerator: ContentGenerator = {
  generate: () => Promise.reject(new GenerationNotConfiguredError()),
}
