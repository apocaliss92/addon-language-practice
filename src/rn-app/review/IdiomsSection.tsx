import { CourseGate } from '../CourseGate.js'
import { useToday } from '../today/use-today.js'
import { EmptyState } from '@dominevo/viewer-kit'
import { useAppT } from '../use-t.js'
import { IdiomsScreen } from './IdiomsScreen.js'

function IdiomsReady(): React.JSX.Element {
  const t = useAppT()
  const today = useToday()
  if (today === null) return <EmptyState icon="quote" title={t('common.loading')} />
  return <IdiomsScreen today={today} />
}

/** The Idioms section: the whole list of the course, behind the same course states as the other sections. */
export function IdiomsSection(): React.JSX.Element {
  return <CourseGate>{() => <IdiomsReady />}</CourseGate>
}
