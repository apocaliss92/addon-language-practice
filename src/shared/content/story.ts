/**
 * Stories: short graded texts to read for pleasure, `content/<pair>/stories/<story>.json`. A story is placed
 * after a unit and uses the words taught up to it; the few words that are new are listed with their chapter.
 * Its questions are never scored, so a story has nothing to do with exercises, cards or the daily mix.
 */
import { z } from 'zod'
import { CONTENT_SCHEMA_VERSION, ContentIdSchema, ExampleSchema, LevelSchema, PairIdSchema, text } from './common.js'
import { LessonItemSchema } from './item.js'
import { FileStampSchema, ReviewSchema } from './lesson.js'

const schemaVersion = z.literal(CONTENT_SCHEMA_VERSION)

export const StoryQuestionSchema = z
  .strictObject({
    /** In the known language, like the questions of a reading exercise. */
    prompt: text,
    options: z.array(text).min(2).max(4),
    answer: z.number().int().min(0),
    /** Why the answer is right: what the chapter says. */
    explanation: text,
  })
  .superRefine((question, ctx) => {
    if (question.answer >= question.options.length) ctx.addIssue({ code: 'custom', message: 'the answer is not one of the options' })
    if (new Set(question.options).size !== question.options.length) ctx.addIssue({ code: 'custom', message: 'two options are the same' })
  })
export type StoryQuestion = z.infer<typeof StoryQuestionSchema>

/** A paragraph is its sentences: each one is read aloud, and translated, on its own. */
export const StoryParagraphSchema = z.array(ExampleSchema).min(1)
export type StoryParagraph = z.infer<typeof StoryParagraphSchema>

export const StoryChapterSchema = z.strictObject({
  /** `<story>-<slug>`: what the learner's progress is written against. */
  id: ContentIdSchema,
  title: text,
  titleTranslation: text,
  paragraphs: z.array(StoryParagraphSchema).min(1),
  /** The words of the chapter the course has not taught yet, with the same record as a lesson's word. */
  words: z.array(LessonItemSchema),
  questions: z.array(StoryQuestionSchema),
})
export type StoryChapter = z.infer<typeof StoryChapterSchema>

export const StorySchema = z.strictObject({
  schemaVersion,
  pair: PairIdSchema,
  level: LevelSchema,
  id: ContentIdSchema,
  /** The unit the story is placed after. */
  after: ContentIdSchema,
  title: text,
  titleTranslation: text,
  /** One or two sentences in the known language that make the learner want to read it. */
  summary: text,
  /** The proper names of the story: they are not words to know. */
  names: z.array(text),
  review: ReviewSchema.optional(),
  chapters: z.array(StoryChapterSchema).min(1),
})
export type Story = z.infer<typeof StorySchema>

/** How many of a story's running words the learner can know from one lesson. */
export const StoryVocabularySchema = z.strictObject({
  lesson: ContentIdSchema,
  level: LevelSchema,
  words: z.array(z.strictObject({ n: z.number().int().min(1), items: z.array(ContentIdSchema) })),
})
export type StoryVocabulary = z.infer<typeof StoryVocabularySchema>

/** What the list shows before a story is opened. */
export const StoryHeaderSchema = StorySchema.omit({ schemaVersion: true, pair: true, names: true, review: true, chapters: true }).extend({
  chapters: z.array(ContentIdSchema).min(1),
  /** The running words, names left out. */
  words: z.number().int().min(1),
  vocabulary: z.array(StoryVocabularySchema),
})
export type StoryHeader = z.infer<typeof StoryHeaderSchema>

/** `<pair>/stories/index.json`, built. */
export const StoryIndexSchema = z.strictObject({ schemaVersion, pair: PairIdSchema, stories: z.array(StoryHeaderSchema) })
export type StoryIndex = z.infer<typeof StoryIndexSchema>

/** The stories of a pair in the catalog: every hash is here, so what a phone keeps can be told from what is stale. */
export const CatalogStoriesSchema = z.strictObject({
  pair: PairIdSchema,
  index: FileStampSchema,
  files: z.array(FileStampSchema.extend({ id: ContentIdSchema, after: ContentIdSchema, level: LevelSchema })),
})
export type CatalogStories = z.infer<typeof CatalogStoriesSchema>
export type CatalogStory = CatalogStories['files'][number]
