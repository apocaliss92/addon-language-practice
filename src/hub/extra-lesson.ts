/**
 * The optional "extra lesson": the hub's language model writes a few more exercises for a level and
 * topic, on demand. Unlike the shipped modules it is not fixed content, so everything the model
 * returns goes through the exercise schema and is dropped when it does not fit.
 */
import { ExerciseSchema, type Exercise, type Language, type Level, type Topic } from '../shared/content-schema.js'

export interface ExtraLessonRequest {
  readonly from: Language
  readonly to: Language
  readonly level: Level
  readonly topic: Topic
}

export function buildExtraLessonPrompt(request: ExtraLessonRequest): { readonly system: string; readonly prompt: string } {
  const system =
    'You write language-learning exercises. Answer with a JSON array only, no prose, no code fence. ' +
    'Each item has a "type" of choice, fill, translate or reorder. ' +
    'choice: {type,prompt,options[],answer(index)}. fill: {type,prompt containing ___,answers[]}. ' +
    'translate: {type,prompt,answers[]}. reorder: {type,prompt,words[],answer[]}.'
  const prompt =
    `Write 6 varied exercises for a learner whose language is "${request.from}" who is learning "${request.to}", ` +
    `CEFR level ${request.level}, topic domain "${request.topic}". Prompts and explanations are in "${request.from}"; ` +
    `answers are in "${request.to}". Use vocabulary and grammar that suit ${request.level} only.`
  return { system, prompt }
}

export type ExtraLessonParse =
  | { readonly ok: true; readonly exercises: readonly Exercise[] }
  | { readonly ok: false; readonly reason: 'unreadable' | 'empty' }

function stripFence(text: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  return (fenced?.[1] ?? text).trim()
}

/** Reads the model's answer; `prefix` makes the ids of the exercises it keeps (`<prefix>-1`, ...). */
export function parseExtraLesson(text: string, prefix: string): ExtraLessonParse {
  let raw: unknown
  try {
    raw = JSON.parse(stripFence(text))
  } catch {
    return { ok: false, reason: 'unreadable' }
  }
  if (!Array.isArray(raw)) return { ok: false, reason: 'unreadable' }
  const exercises: Exercise[] = []
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue
    const parsed = ExerciseSchema.safeParse({ ...item, id: `${prefix}-${exercises.length + 1}` })
    if (parsed.success) exercises.push(parsed.data)
  }
  return exercises.length === 0 ? { ok: false, reason: 'empty' } : { ok: true, exercises }
}

export type ExtraLessonFailure = 'no-model' | 'failed'

/** A model error code as the screen's reason: no model configured is a state, anything else is a failure. */
export function extraLessonFailure(code: string): ExtraLessonFailure {
  return code === 'no-profile' || code === 'unavailable' ? 'no-model' : 'failed'
}
