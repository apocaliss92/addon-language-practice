import { Pressable } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import type { DownloadState } from '../model/downloads.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

const ICON: Readonly<Record<DownloadState, string>> = {
  'on-phone': 'smartphone',
  'not-on-phone': 'download',
  downloading: 'loader',
  queued: 'clock',
  unknown: 'info',
  'waiting-wifi': 'wifi',
  'needs-network': 'cloud-off',
}
const LABEL: Readonly<Record<DownloadState, string>> = {
  'on-phone': 'dl.stateOnPhone',
  'not-on-phone': 'dl.stateNot',
  downloading: 'dl.stateWorking',
  queued: 'dl.stateQueued',
  unknown: 'dl.stateUnknown',
  'waiting-wifi': 'dl.stateWifi',
  'needs-network': 'dl.stateNet',
}

/** Where a unit is, at the right end of its row: on the phone, or one tap to bring it (Wi-Fi only). */
export function DownloadMark({ state, onDownload }: { readonly state: DownloadState; readonly onDownload: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const tappable = state === 'not-on-phone'
  const color = state === 'on-phone' ? colors.success : colors.foregroundMuted
  return (
    <Pressable
      accessibilityRole={tappable ? 'button' : 'image'}
      accessibilityLabel={tappable ? t('dl.get') : t(LABEL[state])}
      disabled={!tappable}
      onPress={onDownload}
      hitSlop={spacing.md}
      testID={`download-${state}`}
    >
      <Icon name={ICON[state]} size={typography.size.xl} color={color} />
    </Pressable>
  )
}
