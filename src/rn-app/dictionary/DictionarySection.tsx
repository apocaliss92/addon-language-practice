import { EmptyState } from '@dominevo/viewer-kit'
import { CourseGate } from '../CourseGate.js'
import { useToday } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { DictionaryScreen } from './DictionaryScreen.js'
import { useDictionaryPair } from './use-dictionary.js'

function DictionaryReady(): React.JSX.Element {
  const t = useAppT()
  const today = useToday()
  const course = useDictionaryPair()
  if (today === null || course === null) return <EmptyState icon="book-a" title={t('common.loading')} />
  return <DictionaryScreen today={today} course={course} />
}

/** The Dictionary section, behind the same course states as the other sections. */
export function DictionarySection(): React.JSX.Element {
  return <CourseGate>{() => <DictionaryReady />}</CourseGate>
}
