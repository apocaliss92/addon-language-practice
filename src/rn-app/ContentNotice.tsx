import { EmptyState } from '@dominevo/viewer-kit'
import { usePractice } from './practice.js'
import { useAppT } from './use-t.js'

/** What a screen says while the course is not there: still asking the hub, the hub cannot be reached, or the hub has nothing for this pair. Null when the content is ready. */
export function ContentNotice({ icon }: { readonly icon: 'book' | 'layers' }): React.JSX.Element | null {
  const t = useAppT()
  const practice = usePractice()
  switch (practice.content) {
    case 'ready':
      return null
    case 'loading':
      return <EmptyState icon={icon} title={t('content.loadingTitle')} body={t('content.loadingBody')} />
    case 'unreachable':
      return <EmptyState icon="wifi-off" tone="danger" title={t('content.unreachableTitle')} body={t('content.unreachableBody')} action={{ label: t('common.retry'), onPress: practice.retryContent }} />
    case 'newer-app':
      return <EmptyState icon={icon} title={t('content.newerTitle')} body={t('content.newerBody')} />
    case 'unreadable':
      return <EmptyState icon={icon} title={t('content.unreadableTitle')} body={t('content.unreadableBody')} />
    case 'empty':
      return <EmptyState icon={icon} title={t('content.emptyTitle')} body={t('content.emptyBody')} />
  }
}
