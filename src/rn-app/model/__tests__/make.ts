/** Exercise builders for the specs: the fields every exercise carries, so a spec names only what it is about. */
import type { Exercise } from '../../../shared/content-schema.js'
import type { OptionLanguage } from '../../../shared/content/exercise.js'

const BASE = { skill: 'writing', activity: 'writing', explanation: 'Because.' } as const

export const choice = (id: string, prompt: string, options: string[], answer: number, items: string[] = [], optionsIn?: OptionLanguage): Exercise => ({ ...BASE, id, items, type: 'choice', prompt, ...(optionsIn === undefined ? {} : { optionsIn }), options, answer })
export const fill = (id: string, prompt: string, answers: string[], items: string[] = []): Exercise => ({ ...BASE, id, items, type: 'fill', prompt, answers, full: prompt.replace('___', answers[0] ?? '') })
export const translate = (id: string, prompt: string, answers: string[]): Exercise => ({ ...BASE, id, items: [], type: 'translate', prompt, answers, full: answers[0] ?? '' })
export const reorder = (id: string, prompt: string, words: string[], answer: string[]): Exercise => ({ ...BASE, id, items: [], type: 'reorder', prompt, words, answer })
export const listening = (id: string, spoken: string, options: string[], answer: number): Exercise => ({ ...BASE, id, items: [], type: 'listening', spoken, options, answer })
export const dictation = (id: string, spoken: string, answers: string[]): Exercise => ({ ...BASE, id, items: [], type: 'dictation', spoken, answers })
export const pronunciation = (id: string, phrase: string, meaning: string): Exercise => ({ ...BASE, id, items: [], type: 'pronunciation', phrase, meaning })
export const match = (id: string, pairs: readonly (readonly [string, string])[]): Exercise => ({ ...BASE, id, items: [], type: 'match', pairs: pairs.map(([left, right]) => ({ left, right })) })
export const reading = (id: string, passage: string, questions: readonly { readonly prompt: string; readonly options: string[]; readonly answer: number }[]): Exercise => ({ ...BASE, id, items: [], type: 'reading', passage, questions: questions.map((q) => ({ ...q })) })
export const gender = (id: string, noun: string, answer: 'masculine' | 'feminine' | 'neuter' | 'common'): Exercise => ({ ...BASE, id, items: [], type: 'gender', noun, answer })
export const idiomMeaning = (id: string, idiom: string, options: string[], answer: number, items: string[] = []): Exercise => ({ ...BASE, activity: 'idioms', id, items, type: 'idiom-meaning', idiom, options, answer })
