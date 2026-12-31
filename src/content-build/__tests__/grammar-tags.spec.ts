/** The grammar spine: reading is tolerant of any tag, writing is strict for a pair that has a spine. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildContent } from '../build.js'
import type { Finding } from '../findings.js'
import { readTree } from '../read-tree.js'
import type { PairTree } from '../tree.js'
import { CatalogSchema } from '../../shared/content/catalog.js'
import { GrammarSpineSchema, type GrammarSpine } from '../../shared/content/grammar.js'
import { LevelIndexSchema, UnitFileSchema, type UnitFile } from '../../shared/content/lesson.js'
import { readUnit } from '../../shared/content/read.js'
import { sampleTree, sampleUnit } from '../../shared/content/__tests__/sample.js'

const NOW = new Date('2026-12-22T00:00:00.000Z')
const codes = (findings: readonly Finding[]): string[] => findings.map((f) => f.code)

const spine = (): GrammarSpine => ({
  schemaVersion: 2,
  pair: 'it-de',
  points: [
    { tag: 'article', label: 'Gli articoli', dependsOn: [] },
    { tag: 'plural', label: 'Il plurale', dependsOn: ['article'] },
  ],
})

/** The sample unit with its one lesson tagged and a second lesson (a copy under another id) with `secondTag`. */
function unitWith(firstTag: string | undefined, extra: Partial<{ exerciseTag: string }> = {}): UnitFile {
  const unit = sampleUnit()
  const lesson = unit.lessons[0]
  if (lesson === undefined) throw new Error('lesson')
  const exercises = extra.exerciseTag === undefined ? lesson.exercises : lesson.exercises.map((e, i) => (i === 0 ? { ...e, grammarTag: extra.exerciseTag } : e))
  return { ...unit, lessons: [{ ...lesson, ...(firstTag === undefined ? {} : { grammarTag: firstTag }), exercises }] }
}

function build(unit: UnitFile, grammar: unknown = spine()) {
  const base = sampleTree().pairs[0] as PairTree
  const level = base.levels[0]
  if (level === undefined) throw new Error('level')
  const pair: PairTree = { ...base, grammar: grammar === null ? null : { file: 'it-de/grammar.json', json: grammar }, levels: [{ ...level, units: [{ file: 'it-de/a1/tiere.json', json: unit }] }] }
  return buildContent({ pairs: [pair] }, NOW)
}

describe('reading is tolerant', () => {
  it('a lesson and an exercise may carry a tag, or none', () => {
    expect(UnitFileSchema.safeParse(unitWith('article')).success).toBe(true)
    expect(UnitFileSchema.safeParse(unitWith(undefined)).success).toBe(true)
    expect(UnitFileSchema.safeParse(unitWith('article', { exerciseTag: 'plural' })).success).toBe(true)
  })

  it('the phone reads a tag it has never heard of', () => {
    const read = readUnit(JSON.parse(JSON.stringify(unitWith('a-tag-from-the-future', { exerciseTag: 'another-one' }))))
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.value.lessons[0]?.grammarTag).toBe('a-tag-from-the-future')
  })
})

describe('writing is strict for a pair with a spine', () => {
  it('a tagged lesson with a known tag builds clean', () => {
    const out = build(unitWith('article'))
    expect(out.findings).toEqual([])
  })

  it('refuses a lesson without a tag', () => {
    expect(codes(build(unitWith(undefined)).findings)).toContain('grammar-tag-missing')
  })

  it('refuses a tag the spine does not list, on a lesson and on an exercise', () => {
    expect(codes(build(unitWith('nonsense')).findings)).toContain('grammar-tag-unknown')
    expect(codes(build(unitWith('article', { exerciseTag: 'nonsense' })).findings)).toContain('grammar-tag-unknown')
  })

  it('refuses a tag introduced before the one it depends on', () => {
    // `plural` depends on `article`, which no earlier lesson carries.
    const out = build(unitWith('plural'))
    expect(codes(out.findings)).toContain('grammar-tag-order')
  })

  it('follows the level index for what comes first, not the file names', () => {
    // `alpha.json` sorts before `tiere.json`, but the level index lists `tiere` first: `article` is introduced before `plural`.
    const first = unitWith('article')
    const second = unitWith('plural')
    const lesson = second.lessons[0]
    if (lesson === undefined) throw new Error('lesson')
    const alpha: UnitFile = { ...second, id: 'alpha', lessons: [{ ...lesson, id: 'alpha-lesson', exercises: lesson.exercises.map((e) => ({ ...e, id: `alpha-lesson-${e.id}` })) }] }
    const base = sampleTree().pairs[0] as PairTree
    const level = base.levels[0]
    if (level === undefined) throw new Error('level')
    const pair: PairTree = {
      ...base,
      grammar: { file: 'it-de/grammar.json', json: spine() },
      levels: [
        {
          ...level,
          index: { ...level.index, json: { ...(level.index.json as object), units: [{ id: 'tiere', title: 'Tiere' }, { id: 'alpha', title: 'Alpha' }] } },
          units: [
            { file: 'it-de/a1/alpha.json', json: alpha },
            { file: 'it-de/a1/tiere.json', json: first },
          ],
        },
      ],
    }
    expect(codes(buildContent({ pairs: [pair] }, NOW).findings)).not.toContain('grammar-tag-order')
  })

  it('refuses a spine that lists a tag twice, depends on an unknown tag, or on a later one', () => {
    const twice = { ...spine(), points: [...spine().points, { tag: 'article', label: 'Ancora', dependsOn: [] }] }
    expect(codes(build(unitWith('article'), twice).findings)).toContain('grammar-spine-duplicate')
    const unknown = { ...spine(), points: [{ tag: 'article', label: 'Gli articoli', dependsOn: ['ghost'] }] }
    expect(codes(build(unitWith('article'), unknown).findings)).toContain('grammar-spine-order')
    const later = { ...spine(), points: [{ tag: 'plural', label: 'Il plurale', dependsOn: ['article'] }, { tag: 'article', label: 'Gli articoli', dependsOn: [] }] }
    expect(codes(build(unitWith('article'), later).findings)).toContain('grammar-spine-order')
  })

  it('a pair with no spine needs no tag', () => {
    expect(build(unitWith(undefined), null).findings).toEqual([])
  })

  it('the built header and the catalog carry the tag', () => {
    const out = build(unitWith('article'))
    const index = out.files.find((f) => f.path === 'it-de/a1/index.json')
    if (index === undefined) throw new Error('index')
    expect(LevelIndexSchema.parse(JSON.parse(index.content)).units[0]?.lessons[0]?.grammarTag).toBe('article')
    expect(out.files.some((f) => f.path === 'it-de/grammar.json')).toBe(true)
    expect(out.catalog.grammars.map((g) => g.pair)).toEqual(['it-de'])
  })
})

describe('an older catalog', () => {
  it('has no grammars and is still read', () => {
    expect(CatalogSchema.parse({ schemaVersion: 2, generatedAt: 'x', levels: [], placements: [] }).grammars).toEqual([])
  })
})

describe('the it-de spine in the repository', () => {
  const tree = readTree(new URL('../../../content', import.meta.url).pathname)
  const raw: unknown = JSON.parse(readFileSync(new URL('../../../content/it-de/grammar.json', import.meta.url), 'utf8'))

  it('has the 59 points of the A1 syllabus and then the 10 of A2 batch 1, the 9 of batch 2 and the 10 of batch 3 and the 10 of batch 4 and the 10 of batch 5 and the 9 of batch 6 and the 9 of batch 7, then the 5 of B1 batch 1, each once, each after what it depends on', () => {
    const spine = GrammarSpineSchema.parse(raw)
    expect(spine.points).toHaveLength(262)
    expect(spine.points.slice(59).map((p) => p.tag)).toEqual([
      'perfect-strong-participles', 'perfect-separable', 'perfect-without-ge', 'perfect-haben-or-sein', 'perfect-questions-negation',
      'subordinate-weil', 'subordinate-dass', 'subordinate-verb-cluster', 'subordinate-wenn', 'subordinate-first',
      'numbers-hundreds-years', 'time-vor-ago', 'modal-preterite', 'conjunction-als', 'two-way-prepositions-motion',
      'position-verbs', 'accusative-prepositions', 'dative-plural', 'pronoun-man',
      'dative-pronouns-plural', 'konjunktiv-haette', 'konjunktiv-koennte', 'pronoun-order', 'konjunktiv-wuerde',
      'adjective-endings-definite', 'adjective-endings-indefinite', 'adjective-endings-accusative', 'adjective-endings-dative', 'adjective-endings-no-article',
      'comparative-er-als', 'comparative-irregular', 'comparison-so-wie', 'superlative-am', 'superlative-attributive',
      'reflexive-accusative', 'reflexive-word-order', 'reflexive-dative', 'konjunktiv-sollte', 'connector-deshalb',
      'verb-preposition-accusative', 'verb-preposition-dative', 'da-compounds', 'wo-compounds', 'weak-nouns',
      'wissen-present', 'indirect-question-w', 'indirect-question-ob', 'dative-prepositions-bei-von', 'infinitive-zu',
      'werden-present', 'future-werden', 'time-accusative', 'destinations-an-auf-in', 'connector-trotzdem',
      'preterite-regular', 'preterite-strong', 'preterite-mixed', 'preterite-or-perfect',
      'relative-nominative', 'relative-accusative', 'relative-embedded', 'pronoun-einer-keiner', 'nouns-from-verbs',
      'question-was-fuer-ein', 'quantifiers-plural', 'conjunction-sondern', 'answer-doch',
      'preterite-narration', 'preterite-strong-groups', 'pluperfect', 'conjunction-nachdem', 'conjunction-bevor-waehrend',
      'infinitive-zu-verbs', 'final-um-zu', 'final-damit', 'conjunction-obwohl', 'conjunction-seitdem-bis',
      'genitive-articles', 'genitive-or-von', 'n-declension', 'adjective-endings-genitive', 'genitive-prepositions',
      'relative-dative', 'relative-preposition', 'pronoun-jemand-irgend', 'adjective-after-etwas', 'relative-was-wo',
      'passive-present', 'passive-agent', 'passive-preterite', 'passive-modal', 'passive-state',
      'conditional-unreal', 'konjunktiv-strong-forms', 'konjunktiv-advice', 'konjunktiv-wishes', 'konjunktiv-past',
      'comparative-attributive', 'comparison-je-desto', 'connector-sowohl-weder', 'connector-entweder-zwar', 'consecutive-sodass',
      'infinitive-lassen', 'infinitive-without-zu', 'brauchen-zu', 'infinitive-ohne-statt-zu', 'da-compound-clause',
      'direction-hin-her', 'prepositions-route', 'future-prediction', 'conjunction-falls', 'conjunction-sobald-solange',
      'verbs-dative-more', 'reciprocal-einander', 'adjective-preposition', 'modal-particles', 'negation-extended',
      'participle-past-adjective', 'participle-present-adjective', 'adjective-as-noun', 'passive-perfect', 'werden-overview',
      'word-formation-nouns', 'word-formation-adjectives', 'conjunction-da', 'connector-adverbs', 'demonstrative-derselbe',
      'adjective-endings-no-article-dative', 'noun-preposition', 'time-prepositions-more', 'relative-genitive',
      'numbers-fractions-percent', 'comparison-clause', 'word-order-midfield',
      'negation-position', 'konjunktiv-past-modal', 'temporal-adverbs-sequence', 'es-placeholder', 'infinitive-past', 'connector-enumerate', 'connector-concessive-adverbs', 'concessive-auch-wenn', 'connector-adversative', 'focus-particles',
      'light-verb-basic', 'nominalisation-temporal', 'nominalisation-cause-contrast', 'ohne-dass-anstatt-dass', 'haben-sein-zu',
      'passive-sich-lassen', 'connector-indem', 'participle-extended-present', 'participle-extended-past', 'passive-modal-past',
      'konjunktiv-1-forms', 'konjunktiv-1-substitute', 'konjunktiv-1-past', 'indirect-speech-questions-commands', 'source-prepositions',
      'numbers-trends', 'comparison-degree', 'verb-transitive-pairs', 'nominalisation-genitive-agent', 'consecutive-connectors',
      'passive-dative-verbs', 'comparison-unreal-als-ob', 'consecutive-zu-um-zu', 'pronoun-man-einen-einem', 'infinitive-passive',
      'conditional-connectors', 'conditional-without-wenn', 'prepositions-formal', 'demonstrative-derjenige', 'passive-impersonal',
      'modal-subjective-certainty', 'future-perfect', 'word-formation-adjectives-more', 'light-verb-prepositional', 'infinitive-scheinen-drohen',
      'relative-wer-der', 'relative-continuing', 'passive-konjunktiv', 'compound-linking',
      'modal-subjective-hearsay', 'adjective-nominal-neuter', 'word-order-emphasis', 'apposition',
      'verb-prefix-inseparable', 'nominalisation-purpose-condition', 'concessive-w-auch-immer', 'double-infinitive', 'adjective-dative',
      'verb-prefix-variable', 'quantifiers-formal', 'loan-noun-plurals', 'article-use',
      'modal-subjective-past', 'passive-bekommen', 'adjective-special-forms', 'word-formation-nouns-more',
      'verb-preposition-meaning', 'connector-clarify', 'word-order-postfield',
    ])
    const seen = new Set<string>()
    for (const p of spine.points) {
      expect(p.dependsOn.every((d) => seen.has(d))).toBe(true)
      expect(seen.has(p.tag)).toBe(false)
      seen.add(p.tag)
    }
  })

  it('is read from the content tree and tags the five pilot lessons', () => {
    const pair = tree.pairs.find((p) => p.pair === 'it-de')
    expect(pair?.grammar).not.toBeNull()
    const unit = UnitFileSchema.parse(JSON.parse(readFileSync(new URL('../../../content/it-de/a1/kennenlernen.json', import.meta.url), 'utf8')))
    expect(unit.lessons.map((l) => [l.id, l.grammarTag])).toEqual([
      ['hallo-sagen', 'noun-capitals'],
      ['ich-heisse', 'verb-second'],
      ['wie-geht-es', 'sein-present'],
      ['du-oder-sie', 'du-sie-register'],
      ['woher-wo', 'w-questions'],
    ])
  })
})
