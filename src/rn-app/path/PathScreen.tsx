import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, FilterChips, Icon, KitScreenScroll, ScreenToolbar, Section } from '@dominevo/viewer-kit'
import { Row } from '../kit.js'
import type { Level } from '../../shared/content-schema.js'
import type { ContinueTarget, GapUnitRow, ReadyUnitRow, UnitRow } from '../model/path.js'
import { plural } from '../plural.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { ContinueCard } from './ContinueCard.js'
import { LevelPicker, type LevelTab } from './LevelPicker.js'
import type { SaveNotice } from '../model/save-notice.js'
import { Notice } from './Notice.js'
import { SaveNoticeLine } from './SaveNoticeLine.js'
import { StateDisc } from './StateDisc.js'
import { unitSubtitle } from './unit-text.js'

export type PathFilter = 'all' | 'phone'

/** What the chosen level shows: its units, or one line saying why it has none to show. */
export type PathBody =
  | { readonly kind: 'units'; readonly rows: readonly UnitRow[]; readonly target: ContinueTarget | null; /** Every unit of the level is here: only then can the level be said to be finished. */ readonly complete: boolean; readonly lessonTotal: number }
  | { readonly kind: 'message'; readonly title: string; readonly body: string }

export interface PathScreenProps {
  readonly title: string
  readonly offline: boolean
  readonly saving: SaveNotice | null
  readonly tabs: readonly LevelTab[]
  readonly selected: Level
  readonly onSelect: (level: Level) => void
  readonly body: PathBody
  readonly filter: PathFilter
  readonly onFilter: (filter: PathFilter) => void
  readonly onOpenUnit: (row: ReadyUnitRow) => void
  readonly onStart: (target: ContinueTarget) => void
  /** What stands at the right end of a unit row (the download state); the chevron when absent. */
  readonly trailing?: (row: ReadyUnitRow) => ReactNode
  readonly placement: { readonly label: string; readonly note: string | null; readonly onPress: () => void } | null
}

function GapRow({ row, last }: { readonly row: GapUnitRow; readonly last: boolean }): React.JSX.Element {
  const t = useAppT()
  const { colors, typography } = useTheme()
  const unreachable = row.reason === 'unreachable'
  const newer = row.reason === 'newer-app'
  return (
    <Row
      label={row.title}
      description={t(unreachable ? 'path.needsNetwork' : newer ? 'path.unitNewer' : 'path.damaged')}
      disabled
      last={last}
      leading={<StateDisc number={row.number} state={{ kind: 'ring', fraction: 0, current: false }} label={row.title} />}
      right={<Icon name={unreachable ? 'cloud-off' : newer ? 'download' : 'x'} size={typography.size.xl} color={colors.foregroundMuted} />}
      testID={`unit-${row.id}`}
    />
  )
}

/** Lessons: the levels, the next thing to do, and the units of the chosen level. */
export function PathScreen(props: PathScreenProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const { body, filter } = props
  const rows = body.kind === 'units' ? body.rows : []
  const phoneCount = rows.filter((r) => r.kind === 'ready').length
  const hasGaps = phoneCount < rows.length
  const shown = filter === 'phone' ? rows.filter((r) => r.kind === 'ready') : rows
  const target = body.kind === 'units' ? body.target : null
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={props.title} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <SaveNoticeLine notice={props.saving} />
        {props.offline ? <Notice icon="wifi-off" text={t('path.offline')} testID="offline-notice" /> : null}
        <LevelPicker tabs={props.tabs} selected={props.selected} onSelect={props.onSelect} />
        {body.kind === 'message' ? (
          <EmptyState icon="book-open" title={body.title} body={body.body} />
        ) : (
          <>
            {target === null ? (
              <Notice icon={body.complete ? 'check' : 'cloud-off'} text={t(body.complete ? 'path.levelDone' : phoneCount === 0 ? 'path.levelNotLoaded' : 'path.levelMissing', { level: props.selected })} />
            ) : (
              <ContinueCard
                kicker={t('path.kicker', { n: target.unit.number, title: target.unit.unit.title })}
                title={target.lesson.lesson.title}
                fraction={target.lesson.state === 'in-progress' ? target.lesson.done / Math.max(1, target.lesson.total) : null}
                count={target.lesson.state === 'in-progress' ? t('path.exercisesDone', { done: target.lesson.done, total: target.lesson.total }) : null}
                action={target.lesson.state === 'in-progress' ? t('common.continue') : t('path.start')}
                onPress={() => props.onStart(target)}
              />
            )}
            {hasGaps ? (
              <FilterChips
                mode="single"
                options={[
                  { id: 'all', label: t('path.filterAll') },
                  { id: 'phone', label: t('path.filterPhone', { n: phoneCount }) },
                ]}
                selected={[filter]}
                onChange={(next) => props.onFilter(next[0] === 'phone' ? 'phone' : 'all')}
              />
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing.lg, paddingHorizontal: spacing.md }}>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{t('path.unitsOf', { level: props.selected })}</Text>
              <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>
                {plural(t, 'path.unitCount', rows.length)} · {plural(t, 'path.lessonCount', body.lessonTotal)}
              </Text>
            </View>
            <Section>
              {shown.map((row, i) =>
                row.kind === 'gap' ? (
                  <GapRow key={row.id} row={row} last={i === shown.length - 1} />
                ) : (
                  <Row
                    key={row.unit.id}
                    label={row.unit.title}
                    description={unitSubtitle(t, row)}
                    last={i === shown.length - 1}
                    leading={<StateDisc number={row.number} state={row.state === 'done' ? { kind: 'done' } : { kind: 'ring', fraction: row.fraction, current: row.state === 'in-progress' }} label={row.unit.title} />}
                    right={props.trailing?.(row)}
                    onPress={() => props.onOpenUnit(row)}
                    testID={`unit-${row.unit.id}`}
                  />
                ),
              )}
            </Section>
          </>
        )}
        {props.placement === null ? null : (
          <Section>
            <Row label={props.placement.label} description={props.placement.note ?? undefined} icon="layers" onPress={props.placement.onPress} last testID="placement" />
          </Section>
        )}
      </KitScreenScroll>
    </View>
  )
}
