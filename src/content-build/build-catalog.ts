/**
 * Turns the authored (or generated) content files into what the hub serves: each file validated
 * against the schema, serialised once, and listed in a catalog with the byte size of exactly that
 * serialisation, so the Downloads screen can state a size before anything is fetched. Pure: the
 * script reads and writes the files, this builds them.
 */
import {
  CatalogSchema,
  ContentModuleSchema,
  PlacementTestSchema,
  SKILLS,
  TOPICS,
  moduleStats,
  type Catalog,
  type CatalogModule,
  type CoverageCell,
  type Level,
  type Skill,
  type Topic,
} from '../shared/content-schema.js'

export interface ContentInput {
  /** Path under `content/`, for messages. */
  readonly file: string
  readonly json: unknown
}

export interface ContentInputs {
  readonly modules: readonly ContentInput[]
  readonly placements: readonly ContentInput[]
}

export interface OutputFile {
  /** Path under `dist/content/`. */
  readonly path: string
  readonly content: string
}

export interface BuiltContent {
  readonly catalog: Catalog
  /** The module and placement files, then `catalog.json`. */
  readonly files: readonly OutputFile[]
  readonly issues: readonly string[]
}

function describeIssues(file: string, error: { issues: readonly { path: PropertyKey[]; message: string }[] }): string[] {
  return error.issues.slice(0, 5).map((i) => `${file}: ${i.path.map(String).join('.') || '(root)'}: ${i.message}`)
}

export function buildCatalog(inputs: ContentInputs, now: Date): BuiltContent {
  const issues: string[] = []
  const files: OutputFile[] = []
  const modules: CatalogModule[] = []
  const seen = new Set<string>()

  for (const input of inputs.modules) {
    const parsed = ContentModuleSchema.safeParse(input.json)
    if (!parsed.success) {
      issues.push(...describeIssues(input.file, parsed.error))
      continue
    }
    const module = parsed.data
    if (seen.has(module.id)) {
      issues.push(`${input.file}: duplicate module id ${module.id}`)
      continue
    }
    seen.add(module.id)
    const content = JSON.stringify(module)
    const stats = moduleStats(module)
    files.push({ path: `modules/${module.id}.json`, content })
    modules.push({
      id: module.id,
      from: module.from,
      to: module.to,
      level: module.level,
      title: module.title,
      version: module.version,
      units: stats.units,
      lessons: stats.lessons,
      words: stats.words,
      bytes: Buffer.byteLength(content, 'utf8'),
    })
  }

  const placements: Catalog['placements'] = []
  for (const input of inputs.placements) {
    const parsed = PlacementTestSchema.safeParse(input.json)
    if (!parsed.success) {
      issues.push(...describeIssues(input.file, parsed.error))
      continue
    }
    const content = JSON.stringify(parsed.data)
    files.push({ path: `placement/${parsed.data.id}.json`, content })
    placements.push({ id: parsed.data.id, from: parsed.data.from, to: parsed.data.to, bytes: Buffer.byteLength(content, 'utf8') })
  }

  const ordered = modules.toSorted((a, b) => a.id.localeCompare(b.id))
  const catalog = CatalogSchema.parse({ generatedAt: now.toISOString(), modules: ordered, placements })
  files.push({ path: 'catalog.json', content: JSON.stringify(catalog) })
  return { catalog, files, issues }
}

export interface MatrixGap {
  readonly skill: Skill
  readonly topic: Topic
}

/** The skill x topic cells a level has no lesson for yet: what the next generation run should fill. */
export function matrixGaps(covered: readonly CoverageCell[], level: Level): readonly MatrixGap[] {
  const gaps: MatrixGap[] = []
  for (const skill of SKILLS) {
    for (const topic of TOPICS) {
      if (!covered.some((c) => c.level === level && c.skill === skill && c.topic === topic)) gaps.push({ skill, topic })
    }
  }
  return gaps
}
