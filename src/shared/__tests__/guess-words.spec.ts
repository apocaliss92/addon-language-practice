import { describe, expect, it } from 'vitest'
import { fetchedFrom } from '../hub-answer.js'
import { assemble, layoutOf } from '../layout.js'
import { AckSchema, ProgressOpSchema, ackOf, applyOps, diffOps, type Ack, type ProgressOp } from '../progress-ops.js'
import { readProgress } from '../progress-read.js'
import { DEFAULT_GUESS_WORDS, ProgressSchema, emptyProgress, guessWordsOf, mergeProgress, setGuessWords, setReminder, type Progress } from '../progress.js'
import { runSync, type SyncPort } from '../sync.js'

const PAIR = 'it-de'
const T0 = new Date('2026-03-10T08:00:00.000Z')
let counter = 0
const newId = (): string => `g${(counter += 1)}`

const withGuess = (count: number): Progress => setGuessWords(emptyProgress(PAIR, T0), count, T0)

/** An answer as a hub from before the setting gives it: the same answer without the field. */
function withoutGuessWords(ack: Ack): unknown {
  const { guessWords: _unknownToIt, ...settings } = ack.settings
  return { ...ack, settings }
}

describe('the "Words to guess" setting', () => {
  it('reads 3 when a document does not say', () => {
    const { guessWords: _absent, ...rest } = emptyProgress(PAIR, T0)
    const older: Progress = rest
    expect(guessWordsOf(older)).toBe(DEFAULT_GUESS_WORDS)
    expect(DEFAULT_GUESS_WORDS).toBe(3)
    expect(readProgress(older, PAIR, T0)?.progress.guessWords).toBe(3)
  })

  it('takes 0 to 10 and refuses 11', () => {
    const op = (guessWords: number): unknown => ({ op: 'settings', id: 's1', basedOn: 0, guessWords })
    expect(ProgressOpSchema.safeParse(op(0)).success).toBe(true)
    expect(ProgressOpSchema.safeParse(op(10)).success).toBe(true)
    expect(ProgressOpSchema.safeParse(op(11)).success).toBe(false)
    expect(ProgressOpSchema.safeParse(op(2.5)).success).toBe(false)
    expect(ProgressSchema.safeParse({ ...emptyProgress(PAIR, T0), guessWords: 11 }).success).toBe(false)
    expect(setGuessWords(emptyProgress(PAIR, T0), 11, T0).guessWords).toBe(10)
    expect(setGuessWords(emptyProgress(PAIR, T0), -1, T0).guessWords).toBe(0)
  })

  it('travels as a settings operation and comes back in the answer', () => {
    const before = emptyProgress(PAIR, T0)
    const ops = diffOps(before, setGuessWords(before, 7, T0), newId)
    expect(ops).toEqual([expect.objectContaining({ op: 'settings', guessWords: 7 })])
    const applied = applyOps(before, ops, [], T0)
    expect(applied.progress.guessWords).toBe(7)
    expect(ackOf(applied.progress, applied.applied, ops).settings.guessWords).toBe(7)
  })

  it('is kept when an app from before the setting saves the reminder', () => {
    const hub = withGuess(7)
    // What an older app sends: the reminder whole, and nothing about the words to guess.
    const older: ProgressOp = { op: 'settings', id: 'old-1', basedOn: hub.settingsRev, reminder: { ...hub.reminder, enabled: true, time: '07:30' } }
    const after = applyOps(hub, [older], [], T0).progress
    expect(after.reminder.time).toBe('07:30')
    expect(after.guessWords).toBe(7)
  })

  it('survives the stored form', () => {
    const layout = layoutOf(withGuess(9))
    const read = assemble(PAIR, { head: layout.head, cards: [], lessons: [], mistakes: null, words: null, notes: null, stories: null }, T0)
    expect(read?.progress.guessWords).toBe(9)
  })

  it('an answer without the field is read, and the phone keeps its own value', async () => {
    const phone = setReminder(withGuess(5), { ...emptyProgress(PAIR, T0).reminder, enabled: true }, T0)
    const outbox: ProgressOp[] = [{ op: 'days', id: 'd1', days: ['2026-03-10'] }]
    const hubAck = withoutGuessWords(ackOf({ ...phone, rev: phone.rev + 1 }, 1))
    expect(AckSchema.safeParse(hubAck).success).toBe(true)
    const port: SyncPort = {
      fetch: async () => ({ progress: null, notModified: true }),
      send: async () => AckSchema.parse(hubAck),
    }
    const result = await runSync({ progress: phone, outbox }, port, newId, T0)
    expect(result.error).toBeNull()
    expect(result.state.progress.guessWords).toBe(5)
  })

  it('a hub that never heard of the setting neither resets it nor is sent it again', async () => {
    const phone = withGuess(5)
    const { guessWords: _unknownToIt, ...hubDocument } = { ...emptyProgress(PAIR, T0), rev: 4 }
    const sent: ProgressOp[] = []
    const port: SyncPort = {
      fetch: async () => fetchedFrom({ progress: hubDocument, notModified: false }, PAIR, T0, 'UTC'),
      send: async (_pair, ops) => {
        sent.push(...ops)
        return ackOf(phone, ops.length)
      },
    }
    const result = await runSync({ progress: phone, outbox: [] }, port, newId, T0)
    expect(result.state.progress.guessWords).toBe(5)
    expect(sent.filter((op) => op.op === 'settings')).toEqual([])
  })

  it('a hub that knows the setting decides it', async () => {
    const phone = withGuess(5)
    const port: SyncPort = {
      fetch: async () => fetchedFrom({ progress: { ...withGuess(8), settingsRev: 3, rev: 4 }, notModified: false }, PAIR, T0, 'UTC'),
      send: async (_pair, ops) => ackOf(phone, ops.length),
    }
    expect((await runSync({ progress: phone, outbox: [] }, port, newId, T0)).state.progress.guessWords).toBe(8)
  })

  it('merges the same whichever copy comes first', () => {
    const a = { ...withGuess(2), settingsRev: 4 }
    const b = { ...withGuess(9), settingsRev: 6 }
    expect(mergeProgress(a, b).guessWords).toBe(9)
    expect(mergeProgress(b, a).guessWords).toBe(9)
    const { guessWords: _absent, ...silent } = b
    expect(mergeProgress(a, silent).guessWords).toBe(2)
    expect(mergeProgress(silent, a).guessWords).toBe(2)
  })
})
