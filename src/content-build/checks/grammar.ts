/**
 * The grammar spine against the lessons. Only for a pair that has a spine: every lesson carries a tag of
 * it, every exercise tag is one of it, and a lesson never introduces a point before the points it depends
 * on. The spine itself lists each tag once, and a tag depends only on tags listed before it.
 */
import { error, type Finding } from '../findings.js'
import { exercisesOf, lessonsOf, type PairModel } from '../model.js'

function checkSpine(model: PairModel): Finding[] {
  if (model.grammar === null) return []
  const { file, spine } = model.grammar
  const findings: Finding[] = []
  const listed = new Set<string>()
  for (const point of spine.points) {
    if (listed.has(point.tag)) findings.push(error('grammar-spine-duplicate', file, `the tag ${point.tag} is listed twice`, [point.tag]))
    for (const dependency of point.dependsOn) {
      if (!listed.has(dependency)) findings.push(error('grammar-spine-order', file, `${point.tag} depends on ${dependency}, which is not listed before it`, [point.tag, dependency]))
    }
    listed.add(point.tag)
  }
  return findings
}

export function checkGrammar(model: PairModel): Finding[] {
  if (model.grammar === null) return []
  const { spine } = model.grammar
  const findings = checkSpine(model)
  const known = new Map(spine.points.map((p) => [p.tag, p]))
  const introduced = new Set<string>()
  for (const ref of lessonsOf(model)) {
    const tag = ref.lesson.grammarTag
    if (tag === undefined) {
      findings.push(error('grammar-tag-missing', ref.file, `lesson ${ref.lesson.id} has no grammarTag; ${model.pair} has a grammar spine`, [ref.lesson.id]))
      continue
    }
    const point = known.get(tag)
    if (point === undefined) {
      findings.push(error('grammar-tag-unknown', ref.file, `lesson ${ref.lesson.id} has the tag ${tag}, which the spine does not list`, [ref.lesson.id, tag]))
      continue
    }
    for (const dependency of point.dependsOn) {
      if (!introduced.has(dependency)) findings.push(error('grammar-tag-order', ref.file, `lesson ${ref.lesson.id} introduces ${tag} before ${dependency}, which it depends on`, [ref.lesson.id, tag, dependency]))
    }
    introduced.add(tag)
  }
  for (const ref of exercisesOf(model)) {
    const tag = ref.exercise.grammarTag
    if (tag !== undefined && !known.has(tag)) findings.push(error('grammar-tag-unknown', ref.file, `exercise ${ref.exercise.id} has the tag ${tag}, which the spine does not list`, [ref.exercise.id, tag]))
  }
  return findings
}
