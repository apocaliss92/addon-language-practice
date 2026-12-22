import type { SaveNotice } from '../model/save-notice.js'
import { useAppT } from '../use-t.js'
import { Notice } from './Notice.js'

/** The line that says an answer is not safely stored yet; nothing when `notice` is null. */
export function SaveNoticeLine({ notice }: { readonly notice: SaveNotice | null }): React.JSX.Element | null {
  const t = useAppT()
  if (notice === null) return null
  return <Notice icon={notice === 'phone' ? 'smartphone' : 'cloud-off'} text={t(notice === 'phone' ? 'save.phone' : 'save.hub')} testID={`save-${notice}`} />
}
