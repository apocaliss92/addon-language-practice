import { describe, expect, it } from 'vitest'
import { ProgressStore } from '../../hub/progress-store.js'
import { memoryDoor } from '../../hub/__tests__/memory-door.js'
import { isLiveWord, type ReviewWord, type StoredWord } from '../dictionary/review-words.js'
import { addDictionaryWord, addWords, emptyProgress, removeDictionaryWord, type Progress } from '../progress.js'
import { applyLocalChange, runSync, type SyncPort, type SyncState } from '../sync.js'

const PAIR = 'it-de'
const ID = 'wd.de.fahren.v.k3x9ab2'
const FAHREN: ReviewWord = { term: 'fahren', meaning: 'andare (con un mezzo)', pos: 'verb' }
const T = new Date('2026-03-10T08:00:00.000Z')
const HOUR = 3_600_000
const DAY = 24 * HOUR

let counter = 0
const newId = (): string => `op${(counter += 1)}`

interface World {
  /** Hours past `T` on the hub's clock, which is the true one. */
  hours: number
  readonly store: ProgressStore
  loseNextAck: boolean
}

async function world(): Promise<World> {
  const w: World = { hours: 0, store: new ProgressStore(memoryDoor(), () => new Date(T.getTime() + w.hours * HOUR)), loseNextAck: false }
  await w.store.init()
  return w
}

function portFor(w: World): SyncPort {
  return {
    fetch: async (pair, rev) => {
      const progress = await w.store.get('u1', pair)
      return progress !== null && rev > 0 && progress.rev === rev ? { progress: null, notModified: true } : { progress, notModified: false }
    },
    send: async (pair, ops) => {
      const ack = await w.store.apply('u1', pair, ops)
      if (w.loseNextAck) {
        w.loseNextAck = false
        throw new Error('connection reset')
      }
      return ack
    },
  }
}

/** A phone and how far its clock is from the hub's. */
interface Phone {
  state: SyncState
  readonly ahead: number
}

const phone = (ahead = 0): Phone => ({ state: { progress: emptyProgress(PAIR, T), outbox: [] }, ahead })
const clockOf = (w: World, p: Phone): Date => new Date(T.getTime() + w.hours * HOUR + p.ahead)
const change = (p: Phone, next: (progress: Progress) => Progress): void => {
  p.state = applyLocalChange(p.state, next(p.state.progress), newId)
}
const add = (w: World, p: Phone): void =>
  change(p, (progress) => {
    const result = addDictionaryWord(progress, ID, FAHREN, clockOf(w, p))
    if (!result.ok) throw new Error(result.reason)
    return result.progress
  })
const remove = (w: World, p: Phone): void => change(p, (progress) => removeDictionaryWord(progress, ID, clockOf(w, p)))
const sync = async (w: World, p: Phone): Promise<void> => {
  p.state = (await runSync(p.state, portFor(w), newId, clockOf(w, p))).state
}
const wordOf = (progress: Progress | null): StoredWord | undefined => progress?.words[ID]
const inReview = (progress: Progress | null): boolean => {
  const word = wordOf(progress)
  return word !== undefined && isLiveWord(word)
}
const onHub = async (w: World): Promise<Progress | null> => w.store.get('u1', PAIR)

describe('a phone whose clock is ahead does not undo what the others did later', () => {
  it('keeps the date the hub gave its addition, so a removal made elsewhere an hour later holds', async () => {
    const w = await world()
    const fast = phone(DAY)
    const other = phone()
    add(w, fast)
    await sync(w, fast)
    // The hub does not take a date from the future, and the phone now holds the hub's.
    expect(wordOf(await onHub(w))?.at).toBe(T.toISOString())
    expect(wordOf(fast.state.progress)?.at).toBe(T.toISOString())
    w.hours = 1
    await sync(w, other)
    remove(w, other)
    await sync(w, other)
    w.hours = 2
    await sync(w, fast)
    await sync(w, other)
    expect([inReview(fast.state.progress), inReview(await onHub(w)), inReview(other.state.progress)]).toEqual([false, false, false])
    // And it stays so: nothing is waiting on the phone to bring the word back at the next pass.
    w.hours = 3
    await sync(w, fast)
    expect(inReview(await onHub(w))).toBe(false)
  })

  it('keeps the date the hub gave its removal, so the word added again elsewhere stays', async () => {
    const w = await world()
    const fast = phone(DAY)
    const other = phone()
    w.hours = -1
    add(w, other)
    await sync(w, other)
    await sync(w, fast)
    w.hours = 0
    remove(w, fast)
    await sync(w, fast)
    expect(wordOf(fast.state.progress)).toEqual({ removed: true, at: T.toISOString() })
    w.hours = 1
    await sync(w, other)
    add(w, other)
    await sync(w, other)
    w.hours = 2
    await sync(w, fast)
    await sync(w, other)
    expect([inReview(fast.state.progress), inReview(await onHub(w)), inReview(other.state.progress)]).toEqual([true, true, true])
  })

  it('an addition the hub took but never acknowledged is not sent as a new one after the removal', async () => {
    const w = await world()
    const fast = phone(DAY)
    const other = phone()
    add(w, fast)
    w.loseNextAck = true
    await sync(w, fast)
    expect(inReview(await onHub(w))).toBe(true)
    expect(wordOf(fast.state.progress)?.at).not.toBe(T.toISOString())
    w.hours = 1
    await sync(w, other)
    remove(w, other)
    await sync(w, other)
    // Something else changes on the phone meanwhile: the queue is squeezed again, and the word's operation stays the one the hub knows.
    change(fast, (progress) => addWords(progress, [{ id: 'hund' }], clockOf(w, fast)))
    w.hours = 2
    await sync(w, fast)
    expect([inReview(fast.state.progress), inReview(await onHub(w))]).toEqual([false, false])
    expect(fast.state.outbox).toEqual([])
  })

  it('an addition the hub first hears of after the removal counts as the later of the two, and from then on is dated by the hub', async () => {
    const w = await world()
    const fast = phone(DAY)
    const other = phone()
    w.hours = -1
    add(w, other)
    await sync(w, other)
    // The fast phone adds the same word on its own and stays offline while the other one takes it out.
    w.hours = 0
    add(w, fast)
    w.hours = 1
    remove(w, other)
    await sync(w, other)
    w.hours = 2
    await sync(w, fast)
    // The hub cannot tell which came first: it received the addition after the removal, so the word is in.
    expect(inReview(await onHub(w))).toBe(true)
    expect(wordOf(fast.state.progress)?.at).toBe(new Date(T.getTime() + 2 * HOUR).toISOString())
    w.hours = 3
    await sync(w, other)
    remove(w, other)
    await sync(w, other)
    w.hours = 4
    await sync(w, fast)
    expect([inReview(fast.state.progress), inReview(await onHub(w))]).toEqual([false, false])
  })
})
