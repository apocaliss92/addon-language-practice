import { useMemo } from 'react'
import type { Item } from '../../shared/content-schema.js'
import type { Learned } from '../model/result-entries.js'
import { usePractice } from '../practice.js'
import { useLearnedLanguage } from '../voice-texts.js'

/**
 * The language of the course and its items by id, from the lessons this phone holds: what says that the right option of a
 * choice is a word of the learned language. An item of a lesson not on the phone is not found, and its option gets no button.
 */
export function useLearned(): Learned {
  const { modules, pair } = usePractice()
  const language = useLearnedLanguage()
  return useMemo(() => {
    const items = new Map<string, Item>()
    for (const module of modules) {
      if (`${module.from}-${module.to}` !== pair) continue
      for (const unit of module.units) for (const lesson of unit.lessons) for (const item of lesson.items) items.set(item.id, item)
    }
    return { language, itemOf: (id) => items.get(id) }
  }, [modules, pair, language])
}
