import { useMemo, useState } from 'react'
import type { Item } from '../../shared/content-schema.js'
import { recogniseCard } from '../../shared/id-maps.js'
import { noteOf } from '../../shared/notes.js'
import { writeNote } from '../../shared/progress.js'
import { otherSentences, type Sentence } from '../../shared/sentences/course-sentences.js'
import { usePractice } from '../practice.js'

/** A word missed this many times is offered another way to remember it. */
export const LAPSES_FOR_HELP = 4
const MORE_SENTENCES = 2

export interface CardHelpState {
  /** The word was missed often enough to offer the help. */
  readonly offered: boolean
  readonly open: boolean
  /** The note as it is saved, or null. It is shown whether or not the help is open. */
  readonly note: string | null
  /** What is in the field, null while it is not being written. */
  readonly draft: string | null
  readonly dirty: boolean
  /** The last Save was refused: there is no room for another note. */
  readonly full: boolean
  readonly sentences: readonly Sentence[]
  readonly show: () => void
  readonly edit: () => void
  readonly write: (text: string) => void
  readonly save: () => void
  readonly discard: () => void
}

/** The help on the back of a card that keeps failing: a local draft of the note, written to the progress on Save alone. */
export function useCardHelp(item: Item, shown: boolean): CardHelpState {
  const { modules, pair, progress, update } = usePractice()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const offered = (progress?.cards[recogniseCard(item.id)]?.lapses ?? 0) >= LAPSES_FOR_HELP
  const note = progress === null ? null : noteOf(progress.notes, item.id)
  const wanted = shown && open
  const sentences = useMemo(
    () => (wanted ? otherSentences(item, modules.filter((m) => `${m.from}-${m.to}` === pair), item.examples[0]?.text ?? null, MORE_SENTENCES) : []),
    [wanted, item, modules, pair],
  )
  const stop = (): void => {
    setDraft(null)
    setFull(false)
  }
  return {
    offered,
    open,
    note,
    draft,
    dirty: draft !== null && draft.trim() !== (note ?? ''),
    full,
    sentences,
    show: () => {
      setOpen(true)
      if (note === null) setDraft('')
    },
    edit: () => setDraft(note ?? ''),
    write: (text) => {
      setDraft(text)
      setFull(false)
    },
    save: () => {
      if (draft === null || progress === null) return
      if (writeNote(progress, item.id, draft, new Date()) === null) return setFull(true)
      update((p, now) => writeNote(p, item.id, draft, now) ?? p)
      stop()
    },
    // Without a note the empty field stays: the help is still open.
    discard: () => {
      stop()
      if (note === null) setDraft('')
    },
  }
}
