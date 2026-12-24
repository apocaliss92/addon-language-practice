import { vi } from 'vitest'
import type { Story, StoryChapter } from '../../../shared/content-schema.js'
import type { PairStories } from '../../use-story-shelf.js'

const s = (text: string, translation: string): { text: string; translation: string } => ({ text, translation })

const chapter = (id: string, title: string): StoryChapter => ({
  id: `der-hund-${id}`,
  title,
  titleTranslation: `${title} (it)`,
  paragraphs: [
    [s('Der Hund schläft.', 'Il cane dorme.'), s('Die Katze ist klein.', 'La gatta è piccola.')],
    [s('Der Garten ist groß.', 'Il giardino è grande.')],
  ],
  words: [{ kind: 'word', pos: 'noun', id: 'garten', term: 'Garten', meaning: 'giardino', level: 'A1', gender: 'masculine', plural: 'Gärten', examples: [] }],
  questions: [{ prompt: 'Chi dorme?', options: ['La gatta', 'Il cane'], answer: 1, explanation: 'Lo dice la prima frase.' }],
})

export const STORY: Story = {
  schemaVersion: 2,
  pair: 'it-de',
  level: 'A1',
  id: 'der-hund',
  after: 'tiere',
  title: 'Der Hund',
  titleTranslation: 'Il cane',
  summary: 'Un cane dorme.',
  names: [],
  review: { date: '2026-12-24', checker: 'second pass', fixed: 0, dropped: 0 },
  chapters: [chapter('eins', 'Morgen'), chapter('zwei', 'Abend')],
}

/** The stories of a world that lists `STORY` and the headers given. */
export function shelfOf(index: PairStories['index']): PairStories {
  return { listed: { pair: 'it-de', index: { bytes: 1, hash: '0000000000000001' }, files: [] }, index, story: vi.fn(async () => STORY) }
}
