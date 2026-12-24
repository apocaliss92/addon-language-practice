/**
 * A pack watched while it is open. Two things close its direction, with one warning, while the searches go
 * on from our own words: a statement or a row that fails, and the file's size, date or inode changing on
 * disk. The file is looked at off the question's path: a question starts one `stat` when the last look
 * started at least `checkEveryMs` ago and none is under way, and is answered without waiting for it, so no
 * keystroke waits for the disk. Nothing looks at the file between questions. A pack overwritten in place
 * therefore still answers the questions that arrive before the next look is due, the question that starts
 * that look, and those that arrive until its `stat` returns; the direction closes then, however long after
 * the overwrite that is. What a `stat` cannot see, a file rewritten with the same size and date, is left to
 * the first statement that fails.
 */
import { statSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { PackDamaged, type PackHandle } from './pack.js'

export interface GuardOptions {
  /** The least time between two looks at one pack file. */
  readonly checkEveryMs?: number
  /** Told at every look: what a spec counts. */
  readonly onCheck?: () => void
}

const CHECK_EVERY_MS = 2000

interface FileMark {
  readonly size: number
  readonly mtimeMs: number
  readonly ino: number
}

function markOf(path: string): FileMark | null {
  try {
    const stat = statSync(path)
    return { size: stat.size, mtimeMs: stat.mtimeMs, ino: stat.ino }
  } catch {
    return null
  }
}

/**
 * A pack that closes itself the first time it cannot be trusted: `onDamage` is told why once, and that
 * call and every later one throw `PackDamaged`.
 */
export function guarded(inner: PackHandle, path: string, onDamage: (reason: string) => void, options: GuardOptions, track: (look: Promise<void>) => void): PackHandle {
  // Once, when the pack is opened: the only look that is waited for.
  const opened = markOf(path)
  const every = options.checkEveryMs ?? CHECK_EVERY_MS
  let broken = false
  let looking = false
  let looked = Number.NEGATIVE_INFINITY
  const damage = (reason: string): void => {
    if (broken) return
    broken = true
    onDamage(reason)
  }
  const fail = (reason: string): never => {
    damage(reason)
    throw new PackDamaged(reason)
  }
  const look = (): void => {
    const now = Date.now()
    if (looking || now - looked < every) return
    looked = now
    looking = true
    options.onCheck?.()
    track(
      stat(path).then(
        (found): FileMark | null => ({ size: found.size, mtimeMs: found.mtimeMs, ino: found.ino }),
        () => null,
      ).then((mark) => {
        looking = false
        if (opened === null || mark === null || mark.size !== opened.size || mark.mtimeMs !== opened.mtimeMs || mark.ino !== opened.ino) damage('the file changed on disk while it was open')
      }),
    )
  }
  const ask = <T>(run: () => T): T => {
    if (broken) return fail('closed')
    look()
    try {
      return run()
    } catch (error) {
      return fail(`it cannot be read: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
    }
  }
  return {
    head: inner.head,
    target: inner.target,
    sourceDate: inner.sourceDate,
    inflected: inner.inflected,
    byFolds: (folds, limit) => ask(() => inner.byFolds(folds, limit)),
    byForms: (folds, limit) => ask(() => inner.byForms(folds, limit)),
    byPrefix: (fold, limit, offset) => ask(() => inner.byPrefix(fold, limit, offset)),
    byKey: (key) => ask(() => inner.byKey(key)),
    formFolds: (id) => ask(() => inner.formFolds(id)),
    statementsRun: () => inner.statementsRun(),
    close: () => inner.close(),
  }
}
