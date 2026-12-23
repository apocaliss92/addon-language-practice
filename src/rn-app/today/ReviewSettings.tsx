import { Text, View } from 'react-native'
import { Section } from '@dominevo/viewer-kit'
import { PLAN_SIZE } from '../model/today/plan.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ActivityRows } from './ActivitiesScreen.js'
import { LengthPicker } from './LengthPicker.js'
import type { ReviewDraftState } from './use-review-draft.js'

/** The daily review's usual length and activities, in Settings. Edited in a draft; the screen's Save / Discard bar writes them. */
export function ReviewSettings({ draft, onVoice }: { readonly draft: ReviewDraftState; readonly onVoice: () => void }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const n = PLAN_SIZE[draft.current.minutes]
  return (
    <>
      <Section title={t('settings.review')}>
        <View style={{ padding: spacing.lg, gap: spacing.md }}>
          <Text style={{ color: colors.foreground, fontSize: typography.size.lg }}>{t('settings.reviewLength')}</Text>
          <LengthPicker value={draft.current.minutes} onChange={draft.setMinutes} />
          <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t(`settings.reviewLengthHint.${n === 1 ? 'one' : 'other'}`, { n })}</Text>
        </View>
      </Section>
      <ActivityRows draft={draft} onVoice={onVoice} title={t('settings.reviewActivities')} />
    </>
  )
}
