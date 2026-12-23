import { EmptyState } from '@dominevo/viewer-kit'
import type { Progress } from '../shared/progress.js'
import { ContentNotice } from './ContentNotice.js'
import { usePractice } from './practice.js'
import { useAppT } from './use-t.js'
import { useVoice } from './voice.js'

export interface Course {
  readonly progress: Progress
  readonly pair: string
}

/**
 * Every screen that needs the learner's course says what is wrong in the same order: still loading, the app too old for the
 * saved progress, no language chosen, the progress still loading, the course unreachable, or not ready for another reason
 * (`ContentNotice`), or the phone has not yet said what its voice can do. Only when none applies is `children` drawn, with the progress and the pair that are certain.
 */
export function CourseGate({ children }: { readonly children: (course: Course) => React.JSX.Element }): React.JSX.Element {
  const t = useAppT()
  const { settled } = useVoice()
  const { ready, content, pair, progress, needsUpdate, retryContent } = usePractice()
  if (!ready) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (needsUpdate && progress === null) return <EmptyState icon="download" title={t('learn.updateTitle')} body={t('learn.updateBody')} />
  const unreachable = <EmptyState icon="wifi-off" tone="danger" title={t('today.failedTitle')} body={t('today.failedBody')} action={{ label: t('common.retry'), onPress: retryContent }} />
  // With no language chosen, a catalog that could not be read is said first: "choose a language" would send the learner to a list that is empty.
  if (pair === null) return content === 'unreachable' ? unreachable : <EmptyState icon="calendar" title={t('today.noPairTitle')} body={t('today.noPairBody')} />
  if (progress === null) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (content === 'unreachable') return unreachable
  if (content !== 'ready') return <ContentNotice icon="layers" />
  // What the phone's voice can do decides which exercises a plan holds: until it has answered, "not known" is not "none".
  if (!settled) return <EmptyState icon="calendar" title={t('common.loading')} />
  return children({ progress, pair })
}
