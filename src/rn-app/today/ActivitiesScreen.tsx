import { useState } from 'react'
import { Text, View } from 'react-native'
import type { ComponentType } from 'react'
import { Icon, KitScreenScroll, ScreenToolbar, Section, ToggleRow } from '@dominevo/viewer-kit'
import { Row, SaveDiscardBar } from '../kit.js'
import { DEVICE_CAPABILITIES } from '../capabilities.js'
import { activityStates } from '../model/today/activities.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import type { ReviewDraftState } from './use-review-draft.js'

const ICONS = { cards: 'layers', listening: 'headphones', writing: 'pencil', speaking: 'mic', idioms: 'quote', reading: 'file-text' } as const

type IconProps = { readonly size?: number | string; readonly color?: string }

/** The kit's toggle row takes an icon component, not a name: one component per activity, made once. */
function iconComponent(name: string): ComponentType<IconProps> {
  const Named = ({ size, color }: IconProps): React.JSX.Element => <Icon name={name} {...(typeof size === 'number' ? { size } : {})} {...(color === undefined ? {} : { color })} />
  return Named
}

const ICON_COMPONENT: Readonly<Record<keyof typeof ICONS, ComponentType<IconProps>>> = {
  cards: iconComponent(ICONS.cards),
  listening: iconComponent(ICONS.listening),
  writing: iconComponent(ICONS.writing),
  speaking: iconComponent(ICONS.speaking),
  idioms: iconComponent(ICONS.idioms),
  reading: iconComponent(ICONS.reading),
}

/** The activities the review draws from: a toggle each, at least one on, and an unavailable one visible with the true reason. */
export function ActivityRows({ draft, title }: { readonly draft: ReviewDraftState; readonly title?: string }): React.JSX.Element {
  const t = useAppT()
  const { colors, typography, spacing } = useTheme()
  const [refused, setRefused] = useState(false)
  const states = activityStates(DEVICE_CAPABILITIES)
  return (
    <View style={{ gap: spacing.lg }}>
      <Section {...(title === undefined ? {} : { title })}>
        {states.map((state, i) => {
          const last = i === states.length - 1
          if (state.reason !== null) {
            return <Row key={state.id} icon={ICONS[state.id]} label={t(`activities.${state.id}`)} description={t(state.reason === 'speak' ? 'activities.noSpeak' : 'activities.noRecognise')} value={t('activities.unavailable')} disabled last={last} testID={`activity-${state.id}`} />
          }
          return <ToggleRow key={state.id} icon={ICON_COMPONENT[state.id]} label={t(`activities.${state.id}`)} description={t(`activities.${state.id}Hint`)} value={draft.current.activities.includes(state.id)} onValueChange={() => setRefused(!draft.toggle(state.id))} last={last} />
        })}
      </Section>
      {refused ? <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('activities.lastOne')}</Text> : null}
    </View>
  )
}

/** The activities screen opened from Today: its own draft and its own Save / Discard. */
export function ActivitiesScreen({ draft, onBack }: { readonly draft: ReviewDraftState; readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing, colors, typography } = useTheme()
  const leave = (): void => {
    draft.discard()
    onBack()
  }
  const saveAndLeave = (): void => {
    draft.save()
    onBack()
  }
  usePushedScreen(true, leave)
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('activities.title')} onBack={leave} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg }}>{t('activities.intro')}</Text>
        <ActivityRows draft={draft} />
      </KitScreenScroll>
      {draft.dirty ? <SaveDiscardBar onSave={saveAndLeave} onDiscard={draft.discard} message={t('activities.save')} dirty /> : null}
    </View>
  )
}
