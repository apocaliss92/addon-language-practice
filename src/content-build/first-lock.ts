import type { IdsLock } from '../shared/content/catalog.js'
import type { Finding } from './findings.js'
import type { PairModel } from './model.js'
import type { PairTree } from './tree.js'
import { validatePair } from './validate.js'

/**
 * What stops a first lock: every error the validator finds on the pair with the lock it would write in place.
 * A lock written over content the validator then refuses would publish ids nobody can build.
 */
export function firstLockBlockers(model: PairModel, tree: PairTree, lock: IdsLock): Finding[] {
  const file = `${model.pair}/ids.lock.json`
  const candidate: PairModel = { ...model, lock: { file, lock }, lockPresent: true }
  return validatePair(candidate, tree).filter((f) => f.severity === 'error')
}
