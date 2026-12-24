import { createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fire, render } from '../../test-kit/render.js'
import { NOW, resetWorld, world } from '../../test-kit/world.js'
import type { CardView } from '../../model/level-flow.js'
import { MAX_NOTES, noteOf } from '../../../shared/notes.js'
import { addWords, writeNote } from '../../../shared/progress.js'
import { CardStep } from '../CardStep.js'
import { LAPSES_FOR_HELP } from '../use-card-help.js'

vi.mock('react', async (original) => (await import('../../test-kit/hooks.js')).reactWithTestHooks(original))
vi.mock('../../practice.js', async () => ({ usePractice: (await import('../../test-kit/world.js')).practiceOfWorld }))
vi.mock('../../voice/ListenButton.js', () => ({ ListenButton: 'ListenButton', ListenLine: ({ children }: { readonly children: unknown }) => children }))

const HUND: CardView = { language: 'de', item: { id: 'hund', kind: 'word', pos: 'noun', gender: 'masculine', term: 'Hund', meaning: 'cane', level: 'A1', examples: [{ text: 'Der Hund schläft.', translation: 'Il cane dorme.' }, { text: 'Mein Hund ist alt.', translation: 'Il mio cane è vecchio.' }] } }

/** The progress with the card of the word missed `lapses` times. */
function missed(lapses: number): void {
  const progress = addWords(resetWorld().progress, [{ id: 'hund:recognise' }], NOW)
  const card = progress.cards['hund:recognise']
  if (card === undefined) throw new Error('no card')
  world.progress = { ...progress, cards: { 'hund:recognise': { ...card, lapses } } }
}

function turned(): ReturnType<typeof render> {
  const screen = render(createElement(CardStep, { card: HUND, group: 'free', intervals: null, saving: null, onRate: () => undefined, onSources: () => undefined }))
  fire(screen.get('card-show'), 'onPress')
  screen.flush()
  return screen
}

const type = (screen: ReturnType<typeof render>, text: string): void => {
  const change = screen.get('card-note-field').props['onChangeText']
  if (typeof change !== 'function') throw new Error('not a field')
  change(text)
  screen.flush()
}
const press = (screen: ReturnType<typeof render>, id: string): void => {
  fire(screen.get(id), 'onPress')
  screen.flush()
}
const bar = (screen: ReturnType<typeof render>): Readonly<Record<string, unknown>> => {
  const [found] = screen.ofType('SaveDiscardBar')
  if (found === undefined) throw new Error('no save bar')
  return found.props
}
const ask = (screen: ReturnType<typeof render>, what: 'onSave' | 'onDiscard'): void => {
  const run = bar(screen)[what]
  if (typeof run === 'function') run()
  screen.flush()
}

describe('another way to remember a word', () => {
  beforeEach(() => missed(LAPSES_FOR_HELP))

  it('is offered on the back of a word missed four times, and not before', () => {
    expect(turned().find('card-help')).not.toBeNull()
    missed(LAPSES_FOR_HELP - 1)
    expect(turned().find('card-help')).toBeNull()
  })

  it('shows other sentences and a place for a note once it is asked for', () => {
    const screen = turned()
    expect(screen.find('card-sentences')).toBeNull()
    press(screen, 'card-help')
    expect(screen.text()).toContain('Mein Hund ist alt.')
    expect(screen.find('card-note-field')).not.toBeNull()
    expect(screen.find('card-help')).toBeNull()
  })

  it('writes the note only on Save, and asks to save or leave it before the card is rated', () => {
    const screen = turned()
    press(screen, 'card-help')
    expect(screen.find('rate-good')).not.toBeNull()
    type(screen, 'come hound')
    expect(noteOf(world.progress.notes, 'hund')).toBeNull()
    expect(screen.find('rate-good')).toBeNull()
    ask(screen, 'onSave')
    expect(noteOf(world.progress.notes, 'hund')).toBe('come hound')
    expect(screen.get('card-note-text').children).toEqual(['come hound'])
    expect(screen.find('rate-good')).not.toBeNull()
  })

  it('Discard goes back to the note that is saved', () => {
    world.progress = writeNote(world.progress, 'hund', 'come hound', NOW) ?? world.progress
    const screen = turned()
    press(screen, 'card-note-edit')
    type(screen, 'altro')
    ask(screen, 'onDiscard')
    expect(screen.get('card-note-text').children).toEqual(['come hound'])
    expect(noteOf(world.progress.notes, 'hund')).toBe('come hound')
  })

  it('a saved note is on the back from then on, whatever the count of the card says, and never on the front', () => {
    missed(0)
    world.progress = writeNote(world.progress, 'hund', 'come hound', NOW) ?? world.progress
    const screen = render(createElement(CardStep, { card: HUND, group: 'free', intervals: null, saving: null, onRate: () => undefined, onSources: () => undefined }))
    expect(screen.find('card-note')).toBeNull()
    press(screen, 'card-show')
    expect(screen.find('card-note')).not.toBeNull()
    expect(screen.find('card-help')).toBeNull()
  })

  it('an emptied note is taken away', () => {
    world.progress = writeNote(world.progress, 'hund', 'come hound', NOW) ?? world.progress
    const screen = turned()
    press(screen, 'card-note-edit')
    type(screen, '')
    ask(screen, 'onSave')
    expect(screen.find('card-note')).toBeNull()
    expect(noteOf(world.progress.notes, 'hund')).toBeNull()
  })

  it('says why a new note cannot be saved when there is no room, and keeps what was typed', () => {
    world.progress = { ...world.progress, notes: Object.fromEntries(Array.from({ length: MAX_NOTES }, (_, i) => [`w${i}`, { text: 'x', at: NOW.toISOString() }])) }
    const screen = turned()
    press(screen, 'card-help')
    type(screen, 'come hound')
    ask(screen, 'onSave')
    expect(screen.find('card-note-full')).not.toBeNull()
    expect(screen.get('card-note-field').props['value']).toBe('come hound')
  })
})
