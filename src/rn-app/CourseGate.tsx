import { EmptyState } from '@dominevo/viewer-kit'
import type { Progress } from '../shared/progress.js'
import { ContentNotice } from './ContentNotice.js'
import { usePractice } from './practice.js'
import { useAppT } from './use-t.js'

export interface Course {
  readonly progress: Progress
  readonly pair: string
}

/**
 * Every screen that needs the learner's course says what is wrong in the same order: still loading, the app too old for the
 * saved progress, no language chosen, the progress still loading, the course unreachable, or not ready for another reason
 * (`ContentNotice`). Only when none applies is `children` drawn, with the progress and the pair that are certain.
 */
export function CourseGate({ children }: { readonly children: (course: Course) => React.JSX.Element }): React.JSX.Element {
  const t = useAppT()
  const { ready, content, pair, progress, needsUpdate, retryContent } = usePractice()
  if (!ready) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (needsUpdate && progress === null) return <EmptyState icon="download" title={t('learn.updateTitle')} body={t('learn.updateBody')} />
  if (pair === null) return <EmptyState icon="calendar" title={t('today.noPairTitle')} body={t('today.noPairBody')} />
  if (progress === null) return <EmptyState icon="calendar" title={t('common.loading')} />
  if (content === 'unreachable') return <EmptyState icon="wifi-off" tone="danger" title={t('today.failedTitle')} body={t('today.failedBody')} action={{ label: t('common.retry'), onPress: retryContent }} />
  if (content !== 'ready') return <ContentNotice icon="layers" />
  return children({ progress, pair })
}
