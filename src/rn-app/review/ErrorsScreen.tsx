import { useMemo } from 'react'
import { View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar } from '@dominevo/viewer-kit'
import { Button } from '../kit.js'
import { DEVICE_CAPABILITIES } from '../capabilities.js'
import { estimateMinutes, mistakeTurns, mistakesOf, unitTitles } from '../model/review/errors.js'
import type { Turn } from '../model/today/run.js'
import { Notice } from '../path/Notice.js'
import { plural } from '../plural.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { ListGroup } from './ListGroup.js'
import { MistakeLine } from './MistakeLine.js'

export interface ErrorsScreenProps {
  readonly today: TodayData
  readonly onBack: () => void
  readonly onTrain: (turns: readonly Turn[]) => void
}

/** The learner's mistakes, by unit: the right form to remember and why. Training them is one button. */
export function ErrorsScreen({ today, onBack, onTrain }: ErrorsScreenProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const { modules } = usePractice()
  usePushedScreen(true, onBack)
  const mistakes = useMemo(() => mistakesOf(today.progress, today.pool, unitTitles(modules), today.day, DEVICE_CAPABILITIES, (g) => t(`gender.${g}`)), [today.progress, today.pool, today.day, modules, t])
  const n = mistakes.rows.length
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('errors.title')} subtitle={n === 0 ? undefined : t('train.mistakesValue', { n })} onBack={onBack} />
      {n === 0 && mistakes.blocked === 0 ? (
        <EmptyState icon="check" title={t('errors.emptyTitle')} body={t('errors.emptyBody')} />
      ) : (
        <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
          {n === 0 ? null : <Button label={t(`errors.train.${n === 1 ? 'one' : 'other'}`, { n, m: estimateMinutes(n) })} size="lg" onPress={() => onTrain(mistakeTurns(mistakes.rows))} testID="errors-train" />}
          {mistakes.groups.map((group) => (
            <ListGroup key={group.title} title={group.title} count={plural(t, 'errors.count', group.rows.length)} testID="errors-group">
              {group.rows.map((row, i) => (
                <MistakeLine key={row.id} line={row.line} explanation={row.explanation} wrong={row.wrong} last={i === group.rows.length - 1} testID={`mistake-${row.id}`} />
              ))}
            </ListGroup>
          ))}
          {mistakes.blocked === 0 ? null : <Notice icon="info" text={plural(t, 'errors.blocked', mistakes.blocked)} testID="errors-blocked" />}
        </KitScreenScroll>
      )}
    </View>
  )
}
