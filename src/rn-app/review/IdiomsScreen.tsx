import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, FilterChips, KitScreenScroll, ScreenToolbar, SearchField } from '@dominevo/viewer-kit'
import { Row } from '../kit.js'
import { LEVELS, type Idiom, type Level } from '../../shared/content-schema.js'
import { filterIdioms, idiomLevels, idiomRows, type IdiomRow } from '../model/review/idiom-list.js'
import { Notice } from '../path/Notice.js'
import { plural } from '../plural.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { ListenButton } from '../voice/ListenButton.js'
import { IdiomDetail } from './IdiomDetail.js'
import { ListGroup } from './ListGroup.js'
import { useIdiomDecks } from './use-idiom-decks.js'

function Status({ row }: { readonly row: IdiomRow }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ alignItems: 'flex-end', gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{row.level}</Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t(`idioms.status.${row.status}`)}</Text>
    </View>
  )
}

/** The right of an idiom's row: its level and state, then its play button. Pressing the button reads the idiom and does not open it. */
export function IdiomRight({ row }: { readonly row: IdiomRow }): React.JSX.Element {
  const { spacing } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Status row={row} />
      <ListenButton text={row.idiom.term} place="idioms.row" testID={`idiom-play-${row.id}`} />
    </View>
  )
}

export interface IdiomsScreenProps {
  readonly today: TodayData
  /** The learner's own: the idioms they have met. Opened from Review, with a way back. */
  readonly mine?: boolean
  readonly onBack?: () => void
}

/**
 * The idioms of the active pair: by theme, searchable, by level. Loading, failed (offline, nothing readable), partial (some
 * levels unreadable, said by name), empty (no deck exists) and ready are told apart; "nothing here" is only said when the decks answered with nothing.
 */
export function IdiomsScreen({ today, mine = false, onBack }: IdiomsScreenProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const { progress } = usePractice()
  const decks = useIdiomDecks(today.pair)
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState<Level | null>(null)
  const [opened, setOpened] = useState<Idiom | null>(null)
  usePushedScreen(onBack !== undefined && opened === null, onBack ?? (() => undefined))
  const all = useMemo(() => (progress === null ? [] : idiomRows(decks.idioms, progress)), [decks.idioms, progress])
  const rows = useMemo(() => (mine ? all.filter((r) => r.status !== 'new') : all), [all, mine])
  const levels = idiomLevels(rows)
  const list = filterIdioms(rows, level, query)
  const title = mine ? t('idioms.mineTitle') : t('app.sections.idioms')
  const toolbar = <ScreenToolbar title={title} {...(decks.state === 'ready' || decks.state === 'partial' ? { subtitle: plural(t, 'idioms.count', rows.length) } : {})} {...(onBack === undefined ? {} : { onBack })} />
  if (opened !== null) return <IdiomDetail idiom={opened} today={today} onBack={() => setOpened(null)} />
  if (decks.state === 'loading') return <View style={{ flex: 1 }}>{toolbar}<EmptyState icon="quote" title={t('idioms.loadingTitle')} body={t('idioms.loadingBody')} /></View>
  if (decks.state === 'failed') return <View style={{ flex: 1 }}>{toolbar}<EmptyState icon="wifi-off" tone="danger" title={t('idioms.failedTitle')} body={t('idioms.failedBody')} action={{ label: t('common.retry'), onPress: decks.retry }} /></View>
  if (decks.state === 'empty') return <View style={{ flex: 1 }}>{toolbar}<EmptyState icon="quote" title={t('idioms.emptyTitle')} body={t('idioms.emptyBody')} /></View>
  if (rows.length === 0) return <View style={{ flex: 1 }}>{toolbar}<EmptyState icon="quote" title={t('idioms.mineEmptyTitle')} body={t('idioms.mineEmptyBody')} /></View>
  return (
    <View style={{ flex: 1 }}>
      {toolbar}
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        {decks.state === 'partial' ? <Notice icon="wifi-off" text={t('idioms.partial', { levels: LEVELS.filter((l) => decks.failed.includes(l)).join(', ') })} testID="idioms-partial" /> : null}
        <SearchField value={query} onChange={setQuery} placeholder={t('idioms.search')} testID="idioms-search" />
        {levels.length === 0 ? null : <FilterChips mode="single" options={[{ id: 'all', label: t('idioms.filter.all') }, ...levels.map((l) => ({ id: l, label: l }))]} selected={[level ?? 'all']} onChange={(next) => setLevel(levels.find((l) => l === next[0]) ?? null)} />}
        {list.groups.length === 0 ? (
          <EmptyState icon="search" title={t('idioms.noMatchTitle')} body={t('idioms.noMatchBody')} />
        ) : (
          list.groups.map((group) => (
            <ListGroup key={group.title} title={group.title} count={String(group.rows.length)}>
              {group.rows.map((row, i) => (
                <Row key={row.id} label={row.idiom.term} description={row.idiom.meaning} last={i === group.rows.length - 1} right={<IdiomRight row={row} />} onPress={() => setOpened(row.idiom)} testID={`idiom-${row.id}`} />
              ))}
            </ListGroup>
          ))
        )}
      </KitScreenScroll>
    </View>
  )
}
