/**
 * A small, valid German-for-Italians tree used by the specs: one level, one unit, one lesson of ten
 * exercises, and a lock. Each spec changes one thing and expects one finding, so a check that stops
 * working turns a spec red.
 */
import type { IdiomDeck, LevelSource, PlacementTest, UnitFile } from '../lesson.js'
import type { IdsLock } from '../catalog.js'
import type { ContentTree, PairTree } from '../../../content-build/tree.js'

const ex = (text: string, translation: string): { text: string; translation: string } => ({ text, translation })

const common = (id: string, items: readonly string[], skill: 'reading' | 'listening' | 'writing' | 'speaking', activity: 'cards' | 'listening' | 'writing' | 'speaking' | 'idioms' | 'reading') => ({
  id,
  items: [...items],
  skill,
  activity,
  explanation: 'Spiegazione.',
})

export const SAMPLE_PAIR = 'it-de'

export function sampleUnit(): UnitFile {
  return {
    schemaVersion: 2,
    pair: SAMPLE_PAIR,
    level: 'A1',
    id: 'tiere',
    title: 'Tiere',
    review: { date: '2026-12-22', checker: 'second pass', fixed: 0, dropped: 0 },
    lessons: [
      {
        id: 'hund-und-katze',
        title: 'Hund und Katze',
        canDo: 'Posso nominare due animali.',
        topic: 'personal',
        grammar: 'articolo determinativo',
        intro: { text: 'I nomi tedeschi hanno un genere.', examples: [ex('Der Hund schläft.', 'Il cane dorme.'), ex('Die Katze schläft.', 'Il gatto dorme.')] },
        items: [
          { kind: 'word', pos: 'noun', id: 'hund', term: 'Hund', meaning: 'cane', level: 'A1', gender: 'masculine', plural: 'Hunde', illustrable: true, examples: [ex('Der Hund schläft.', 'Il cane dorme.')] },
          { kind: 'word', pos: 'noun', id: 'katze', term: 'Katze', meaning: 'gatto', level: 'A1', gender: 'feminine', plural: 'Katzen', illustrable: true, examples: [ex('Die Katze ist klein.', 'Il gatto è piccolo.')] },
          { kind: 'word', pos: 'verb', id: 'aufstehen', term: 'aufstehen', meaning: 'alzarsi', level: 'A1', separable: true, examples: [ex('Ich stehe früh auf.', 'Mi alzo presto.')] },
        ],
        exercises: [
          { ...common('hund-und-katze-hund-wahl', ['hund'], 'reading', 'cards'), type: 'choice', optionsIn: 'learned', prompt: 'Come si dice «cane»?', options: ['Hund', 'Katze', 'Haus'], answer: 0 },
          { ...common('hund-und-katze-katze-wahl', ['katze'], 'reading', 'cards'), type: 'choice', optionsIn: 'learned', prompt: 'Come si dice «gatto»?', options: ['Hund', 'Haus', 'Katze'], answer: 2 },
          { ...common('hund-und-katze-hund-luecke', ['hund'], 'writing', 'writing'), type: 'fill', prompt: 'Der ___ schläft.', answers: ['Hund'], full: 'Der Hund schläft.' },
          { ...common('hund-und-katze-katze-luecke', ['katze'], 'writing', 'writing'), type: 'fill', prompt: 'Die ___ ist klein.', answers: ['Katze'], full: 'Die Katze ist klein.' },
          { ...common('hund-und-katze-katze-uebersetzen', ['katze'], 'writing', 'writing'), type: 'translate', prompt: 'Il gatto dorme.', answers: ['Die Katze schläft.'], full: 'Die Katze schläft.' },
          { ...common('hund-und-katze-hund-ordnen', ['hund'], 'writing', 'writing'), type: 'reorder', prompt: 'Il cane dorme.', words: ['schläft', 'Hund', 'Der'], answer: ['Der', 'Hund', 'schläft'] },
          { ...common('hund-und-katze-hund-hoeren', ['hund'], 'listening', 'listening'), type: 'listening', spoken: 'Der Hund schläft.', options: ['Il cane dorme.', 'Il gatto dorme.'], answer: 0 },
          { ...common('hund-und-katze-katze-diktat', ['katze'], 'listening', 'listening'), type: 'dictation', spoken: 'Die Katze ist klein.', answers: ['Die Katze ist klein.'] },
          { ...common('hund-und-katze-hund-genus', ['hund'], 'reading', 'cards'), type: 'gender', noun: 'Hund', answer: 'masculine' },
          { ...common('hund-und-katze-hund-sprechen', ['hund'], 'speaking', 'speaking'), type: 'pronunciation', phrase: 'Der Hund schläft.', meaning: 'Il cane dorme.' },
          { ...common('hund-und-katze-aufstehen-uebersetzen', ['aufstehen'], 'writing', 'writing'), type: 'translate', prompt: 'Mi alzo presto.', answers: ['Ich stehe früh auf.'], full: 'Ich stehe früh auf.' },
        ],
      },
    ],
  }
}

export function sampleLevel(): LevelSource {
  return { schemaVersion: 2, pair: SAMPLE_PAIR, level: 'A1', title: 'Deutsch A1', version: '1.0.0', source: 'authored', units: [{ id: 'tiere', title: 'Tiere' }] }
}

export function sampleLock(): IdsLock {
  return {
    schemaVersion: 2,
    pair: SAMPLE_PAIR,
    items: { hund: { term: 'Hund' }, katze: { term: 'Katze' }, aufstehen: { term: 'aufstehen' } },
    lessons: ['hund-und-katze'],
    exercises: ['hund-und-katze-hund-wahl'],
    stories: {},
    removed: [],
    renamed: [],
  }
}

export function samplePlacement(): PlacementTest {
  return {
    schemaVersion: 2,
    pair: SAMPLE_PAIR,
    items: [{ level: 'A1', exercise: { ...common('placement-hund', [], 'reading', 'cards'), type: 'choice', optionsIn: 'learned', prompt: 'Quale parola significa «casa»?', options: ['Haus', 'Katze', 'Hund'], answer: 0 } }],
  }
}

export function sampleDeck(): IdiomDeck {
  return {
    schemaVersion: 2,
    pair: SAMPLE_PAIR,
    level: 'A1',
    idioms: [
      {
        kind: 'idiom', id: 'hund-begraben', term: 'Da liegt der Hund begraben', literal: 'Lì giace il cane sepolto', meaning: 'Ecco il vero problema',
        equivalent: 'Ecco il busillis', equivalence: 'different-image', register: 'colloquial', usage: 'Quando si scopre la causa di un problema.', theme: 'problemi', level: 'A1',
        examples: [ex('Da liegt der Hund begraben.', 'Ecco il vero problema.'), ex('Ich glaube, da liegt der Hund begraben.', 'Credo che il problema sia lì.')],
      },
    ],
  }
}

export interface SampleParts {
  readonly units: readonly { readonly file: string; readonly json: unknown }[]
}

export function sampleTree(): ContentTree {
  const pair: PairTree = {
    pair: SAMPLE_PAIR,
    lock: { file: 'it-de/ids.lock.json', json: sampleLock() },
    idMap: null,
    placement: { file: 'it-de/placement.json', json: samplePlacement() },
    levels: [
      {
        level: 'a1',
        index: { file: 'it-de/a1/index.json', json: sampleLevel() },
        units: [{ file: 'it-de/a1/tiere.json', json: sampleUnit() }],
        idioms: { file: 'it-de/a1/idioms.json', json: sampleDeck() },
      },
    ],
  }
  return { pairs: [pair] }
}
