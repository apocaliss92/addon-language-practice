import { SelectRow } from '@dominevo/viewer-kit'
import { guessWordsOf, MAX_GUESS_WORDS, setGuessWords } from '../shared/progress.js'
import { usePractice } from './practice.js'
import { useAppT } from './use-t.js'

/** How many words the study reminder asks to guess, none to ten: the last row of the reminder's card. */
export function GuessWordsRow(): React.JSX.Element | null {
  const t = useAppT()
  const { progress, update } = usePractice()
  if (progress === null) return null
  const options = Array.from({ length: MAX_GUESS_WORDS + 1 }, (_, count) => ({ value: count, label: count === 0 ? t('settings.guessNone') : String(count) }))
  return <SelectRow label={t('settings.guessWords')} options={options} value={guessWordsOf(progress)} onChange={(count) => update((p, now) => setGuessWords(p, count, now))} last />
}
