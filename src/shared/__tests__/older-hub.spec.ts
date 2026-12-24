import { describe, expect, it } from 'vitest'
import { fetchedFrom } from '../hub-answer.js'
import { noteOf } from '../notes.js'
import { FIRST_OP_KINDS, OP_KINDS, ProgressOpSchema, ackOf, applyOps, type Ack, type ProgressOp } from '../progress-ops.js'
import { ACTIVITIES, addWords, emptyProgress, setActivities, writeNote, type Progress } from '../progress.js'
import { placeInStory } from '../story-progress.js'
import { OpsRejected, applyLocalChange, runSync, type SyncPort, type SyncState } from '../sync.js'

const NOW = new Date('2026-03-10T08:00:00.000Z')
const LATER = new Date('2026-03-11T08:00:00.000Z')
const PAIR = 'it-de'
let counter = 0
const newId = (): string => `op${(counter += 1)}`
const start = (): Progress => addWords(emptyProgress(PAIR, NOW), [{ id: 'hund:recognise' }], NOW)

function noted(progress: Progress, text: string, now = NOW): Progress {
  const next = writeNote(progress, 'hund', text, now)
  if (next === null) throw new Error('full')
  return next
}

interface Hub extends SyncPort {
  readonly doc: () => Progress
  /** Every batch that reached the hub, refused ones included. */
  readonly batches: (readonly ProgressOp[])[]
  /** The hub is replaced by one of this version, over the same document. */
  readonly update: () => void
}

/**
 * A hub over one document, answering in the words of the wire. Until it is updated it is one from before notes,
 * stories and the count of activities: it refuses a batch with a note or a story in it, says nothing of what it
 * takes, and neither stores nor answers the newer parts.
 */
function hub(initial: Progress, now: () => Date = () => NOW): Hub {
  let doc = initial
  let applied: readonly string[] = []
  let current = false
  const batches: (readonly ProgressOp[])[] = []
  const asOlder = (progress: Progress): unknown => {
    const { activitiesKnown: _known, notes: _notes, stories: _stories, ...rest } = progress
    return { ...rest, activities: rest.activities.filter((id) => ACTIVITIES.indexOf(id) < 6) }
  }
  return {
    doc: () => doc,
    batches,
    update: () => {
      current = true
    },
    fetch: async (pair, rev) => {
      const same = rev > 0 && rev === doc.rev
      const answer = { progress: same ? null : current ? doc : asOlder(doc), notModified: same, ...(current ? { takes: OP_KINDS } : {}) }
      return fetchedFrom(JSON.parse(JSON.stringify(answer)), pair, NOW, 'UTC')
    },
    send: async (_pair, ops): Promise<Ack> => {
      batches.push(ops)
      if (!current && ops.some((op) => op.op === 'notes' || op.op === 'stories')) throw new OpsRejected('invalid operations')
      const understood = current ? ops : ops.map((op) => (op.op === 'settings' ? (({ activitiesKnown: _known, ...rest }) => rest)(op) : op))
      const result = applyOps(doc, understood.map((op) => ProgressOpSchema.parse(op)), applied, now())
      doc = result.progress
      applied = result.appliedIds
      const ack = ackOf(doc, result.applied, ops)
      if (current) return ack
      const { activitiesKnown: _known, ...settings } = ack.settings
      return { ...ack, notes: {}, settings: { ...settings, activities: settings.activities.filter((id) => ACTIVITIES.indexOf(id) < 6) } }
    },
  }
}

const notesSent = (server: Hub): number => server.batches.filter((batch) => batch.some((op) => op.op === 'notes')).length
const withNote = (text: string): SyncState => applyLocalChange({ progress: start(), outbox: [] }, noted(start(), text), newId)

describe('the operations a hub takes', () => {
  it('are every kind this version knows, and the first ones are all but the notes and the stories', () => {
    expect([...OP_KINDS].toSorted()).toEqual(ProgressOpSchema.options.map((option) => option.shape.op.value).toSorted())
    expect(OP_KINDS.filter((kind) => !FIRST_OP_KINDS.some((first) => first === kind))).toEqual(['notes', 'stories'])
  })

  it('are read from its answer, and an answer that does not say or cannot be read says nothing', () => {
    expect(fetchedFrom({ progress: null, notModified: true, takes: ['cards', 'notes'] }, PAIR, NOW, 'UTC')).toEqual({ progress: null, notModified: true, takes: ['cards', 'notes'] })
    expect(fetchedFrom({ progress: null, notModified: true }, PAIR, NOW, 'UTC')).toEqual({ progress: null, notModified: true })
    expect(fetchedFrom({ progress: null, notModified: false, takes: 'all' }, PAIR, NOW, 'UTC')).toEqual({ progress: null, notModified: false })
  })
})

describe('a note and a hub from before notes', () => {
  it('waits on the phone: it is never sent to that hub, the rest is, and nothing is refused', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    let state = withNote('come il cane di Anna')
    for (let pass = 0; pass < 3; pass += 1) {
      const result = await runSync(state, server, newId, NOW)
      expect(result).toMatchObject({ error: null, rejected: 0, waiting: 1 })
      state = result.state
    }
    expect(notesSent(server)).toBe(0)
    expect(Object.keys(server.doc().cards)).toEqual(['hund:recognise'])
    expect(noteOf(state.progress.notes, 'hund')).toBe('come il cane di Anna')
    expect(state.outbox.map((op) => op.op)).toEqual(['notes'])
  })

  it('is sent once, on the first sync after the hub was updated, though nothing else changed there', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    const before = await runSync(withNote('come il cane di Anna'), server, newId, NOW)
    const idle = await runSync(before.state, server, newId, NOW)
    server.update()
    const after = await runSync(idle.state, server, newId, LATER)
    expect(after).toMatchObject({ error: null, rejected: 0, waiting: 0 })
    expect(noteOf(server.doc().notes, 'hund')).toBe('come il cane di Anna')
    expect(after.state.outbox).toEqual([])
    await runSync(after.state, server, newId, LATER)
    expect(notesSent(server)).toBe(1)
  })

  it('does not write over a later note another phone gave the updated hub', async () => {
    const server = hub(emptyProgress(PAIR, NOW), () => LATER)
    const waiting = await runSync(withNote('prima'), server, newId, NOW)
    server.update()
    const other = await runSync({ progress: start(), outbox: [] }, server, newId, LATER)
    await runSync(applyLocalChange(other.state, noted(other.state.progress, 'dopo', LATER), newId), server, newId, LATER)
    const back = await runSync(waiting.state, server, newId, LATER)
    expect(noteOf(server.doc().notes, 'hund')).toBe('dopo')
    expect(noteOf(back.state.progress.notes, 'hund')).toBe('dopo')
    expect(back.state.outbox).toEqual([])
  })

  it('survives a queue dropped for its size: the next sync finds the note again and keeps it waiting', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    const dropped = await runSync({ progress: noted(start(), 'come il cane di Anna'), outbox: [], dirty: true }, server, newId, NOW)
    expect(dropped.state.outbox.map((op) => op.op)).toEqual(['notes'])
    expect(notesSent(server)).toBe(0)
  })
})

describe('a review activity the hub does not know', () => {
  const six = ACTIVITIES.slice(0, 6)

  it('stays off on the phone when that hub answers with its document, and no settings change is made up for it', async () => {
    const off = { ...setActivities(emptyProgress(PAIR, NOW), six, NOW), rev: 5, settingsRev: 2 }
    // Another phone moved the hub's document on: the answer is the whole document, as an older hub writes it.
    const server = hub({ ...off, rev: 6, level: 'A2' })
    const result = await runSync({ progress: off, outbox: [] }, server, newId, NOW)
    expect(result.error).toBeNull()
    expect(result.state.progress.level).toBe('A2')
    expect(result.state.progress.activities).toEqual(six)
    expect(server.batches).toEqual([])
  })

  it('the choice of a hub that knows it, on or off, still reaches the phone', async () => {
    const off = { ...setActivities(emptyProgress(PAIR, NOW), six, NOW), rev: 5, settingsRev: 2 }
    const server = hub({ ...emptyProgress(PAIR, NOW), rev: 6, settingsRev: 3 })
    server.update()
    expect((await runSync({ progress: off, outbox: [] }, server, newId, NOW)).state.progress.activities).toEqual(ACTIVITIES)
    const on = { ...emptyProgress(PAIR, NOW), rev: 5, settingsRev: 2 }
    const chosen = hub({ ...off, rev: 6, settingsRev: 3 })
    chosen.update()
    expect((await runSync({ progress: on, outbox: [] }, chosen, newId, NOW)).state.progress.activities).toEqual(six)
  })
})

describe('a place in a story and a hub from before stories', () => {
  const storiesSent = (server: Hub): number => server.batches.filter((batch) => batch.some((op) => op.op === 'stories')).length
  const reading = (from: Progress): Progress => placeInStory(from, 'der-brief', { chapter: 'der-brief-eins', paragraph: 2 }, NOW)
  const withPlace = (): SyncState => applyLocalChange({ progress: start(), outbox: [] }, reading(start()), newId)

  it('waits on the phone: it is never sent to that hub, the rest of the batch is, and nothing is refused', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    let state = withPlace()
    for (let pass = 0; pass < 3; pass += 1) {
      const result = await runSync(state, server, newId, NOW)
      expect(result).toMatchObject({ error: null, rejected: 0, waiting: 1 })
      state = result.state
    }
    expect(storiesSent(server)).toBe(0)
    expect(Object.keys(server.doc().cards)).toEqual(['hund:recognise'])
    expect(state.progress.stories['der-brief']).toMatchObject({ chapter: 'der-brief-eins', paragraph: 2 })
    expect(state.outbox.map((op) => op.op)).toEqual(['stories'])
  })

  it('is sent once, on the first sync after the hub was updated, though nothing else changed there', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    const before = await runSync(withPlace(), server, newId, NOW)
    const idle = await runSync(before.state, server, newId, NOW)
    server.update()
    const after = await runSync(idle.state, server, newId, LATER)
    expect(after).toMatchObject({ error: null, rejected: 0, waiting: 0 })
    expect(server.doc().stories['der-brief']).toMatchObject({ chapter: 'der-brief-eins', paragraph: 2 })
    expect(after.state.outbox).toEqual([])
    await runSync(after.state, server, newId, LATER)
    expect(storiesSent(server)).toBe(1)
  })

  it('waits next to a note, each as one operation, and both go together to the updated hub', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    const both = applyLocalChange(withPlace(), noted(reading(start()), 'come il cane di Anna'), newId)
    const waiting = await runSync(both, server, newId, NOW)
    expect(waiting).toMatchObject({ error: null, rejected: 0, waiting: 2 })
    expect(waiting.state.outbox.map((op) => op.op).toSorted()).toEqual(['notes', 'stories'])
    server.update()
    const after = await runSync(waiting.state, server, newId, LATER)
    expect(after.state.outbox).toEqual([])
    expect(noteOf(server.doc().notes, 'hund')).toBe('come il cane di Anna')
    expect(server.doc().stories['der-brief']).toMatchObject({ paragraph: 2 })
  })

  it('survives a queue dropped for its size: the next sync finds the place again and keeps it waiting', async () => {
    const server = hub(emptyProgress(PAIR, NOW))
    const dropped = await runSync({ progress: reading(start()), outbox: [], dirty: true }, server, newId, NOW)
    expect(dropped.state.outbox.map((op) => op.op)).toEqual(['stories'])
    expect(storiesSent(server)).toBe(0)
  })
})
