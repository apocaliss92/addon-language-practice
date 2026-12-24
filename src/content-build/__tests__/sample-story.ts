import type { Story } from '../../shared/content/story.js'

const s = (text: string): { text: string; translation: string } => ({ text, translation: 'Traduzione.' })

/** A valid story for the sample course (three items): one chapter, one new word. It is a sample, not literature. */
export function sampleStory(): Story {
  return {
    schemaVersion: 2,
    pair: 'it-de',
    level: 'A1',
    id: 'der-lange-tag',
    after: 'tiere',
    title: 'Minka ist klein',
    titleTranslation: 'Minka è piccola',
    summary: 'Un cane, una gatta e una giornata lunga.',
    names: [{ name: 'Minka', kind: 'person' }],
    review: { date: '2026-12-24', checker: 'second pass', fixed: 0, dropped: 0 },
    chapters: [
      {
        id: 'der-lange-tag-morgen',
        title: 'Der Hund schläft',
        titleTranslation: 'Il cane dorme',
        paragraphs: [
          [s('Der Garten ist klein.'), s('Der Garten schläft.')],
          ...Array.from({ length: 9 }, () => [s('Die Katze ist klein.'), s('Minka schläft.'), s('Ich stehe früh auf.'), s('Der Hund schläft.')]),
        ],
        words: [{ kind: 'word', pos: 'noun', id: 'garten', term: 'Garten', meaning: 'giardino', level: 'A1', gender: 'masculine', plural: 'Gärten', examples: [s('Der Garten ist klein.')] }],
        questions: [
          { prompt: 'Chi dorme?', options: ['Il cane', 'Nessuno'], answer: 0, explanation: '«Der Hund schläft.»' },
          { prompt: 'Com’è la gatta?', options: ['Grande', 'Piccola'], answer: 1, explanation: '«Die Katze ist klein.»' },
        ],
      },
    ],
  }
}
