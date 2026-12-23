import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { EmptyState, FilterChips, KitScreenScroll, ScreenToolbar, SearchField } from '@dominevo/viewer-kit'
import { Button, Row } from '../kit.js'
import { splitPair } from '../../shared/content/common.js'
import { articleOf, profileOf } from '../../shared/languages/index.js'
import { SourcesScreen } from '../dictionary/SourcesScreen.js'
import { WordPage } from '../dictionary/WordPage.js'
import { WordSheet } from '../dictionary/WordSheet.js'
import { dictionaryWordRows } from '../model/dictionary/word-cards.js'
import { labelTerm } from '../model/level-flow.js'
import { pageOf, type RowGroup } from '../model/review/paging.js'
import { filterWords, pluralShown, verbForms, wordCatalog, wordCounts, wordRows, type WordFilter, type WordRow } from '../model/review/words.js'
import { plural } from '../plural.js'
import { usePractice } from '../practice.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { itemSpeechOf } from '../model/voice/listen-text.js'
import { ListenButton } from '../voice/ListenButton.js'
import { GenderBox } from './GenderBox.js'
import { ListGroup } from './ListGroup.js'
import { StrengthMark } from './StrengthMark.js'

const PAGE = 40

const FILTERS: readonly WordFilter[] = ['all', 'unsure', 'new']

function describe(row: WordRow): string {
  const form = pluralShown(row.item, row.language) ?? verbForms(row.item)
  return form === null ? row.item.meaning : `${form} · ${row.item.meaning}`
}

function groupsOf(rows: readonly WordRow[]): readonly RowGroup<WordRow>[] {
  return [...new Set(rows.map((r) => r.unit))].map((title) => ({ title, rows: rows.filter((r) => r.unit === title) }))
}

/** The right of a word's row: how well it is known, then its play button. Pressing the button reads the word and does not open its sheet. */
function WordRight({ row }: { readonly row: WordRow }): React.JSX.Element {
  const { spacing } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <StrengthMark strength={row.strength} />
      <ListenButton text={itemSpeechOf(row.item, row.language)} place="words.row" testID={`word-play-${row.id}`} />
    </View>
  )
}

/**
 * The words the learner has met, by unit, then the ones added from the dictionary, with how well each is
 * known; searchable, filterable, shown a page at a time. A row opens the word's sheet, and the sheet its page.
 */
export function WordsScreen({ onBack }: { readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const { modules, pair, progress } = usePractice()
  const [filter, setFilter] = useState<WordFilter>('all')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [sheet, setSheet] = useState<string | null>(null)
  const [opened, setOpened] = useState<string | null>(null)
  const [sources, setSources] = useState(false)
  usePushedScreen(opened === null, onBack)
  const catalog = useMemo(() => wordCatalog(modules.filter((m) => `${m.from}-${m.to}` === pair)), [modules, pair])
  const learned = pair === null ? null : (splitPair(pair)?.to ?? null)
  const added = t('dict.group.dictionary')
  const rows = useMemo(() => (progress === null ? [] : [...wordRows(catalog, progress), ...(learned === null ? [] : dictionaryWordRows(progress, learned, progress.level ?? 'A1', added))]), [catalog, progress, learned, added])
  const counts = wordCounts(rows)
  const shown = useMemo(() => filterWords(rows, filter, query), [rows, filter, query])
  const page = pageOf(groupsOf(shown), limit)
  const language = rows[0]?.language
  const known = modules.find((m) => `${m.from}-${m.to}` === pair)?.from
  const change = (next: () => void): void => {
    next()
    setLimit(PAGE)
  }
  if (sources) return <SourcesScreen onBack={() => setSources(false)} />
  if (opened !== null) return <WordPage id={opened} onBack={() => setOpened(null)} />
  return (
    <View style={{ flex: 1 }}>
      <WordSheet
        id={sheet}
        onClose={() => setSheet(null)}
        onOpen={(id) => {
          setSheet(null)
          setOpened(id)
        }}
        onSources={() => {
          setSheet(null)
          setSources(true)
        }}
      />
      <ScreenToolbar title={t('train.words')} subtitle={plural(t, 'words.count', counts.all)} onBack={onBack} />
      {rows.length === 0 ? (
        <EmptyState icon="library" title={t('words.emptyTitle')} body={t('words.emptyBody')} />
      ) : (
        <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
          <SearchField value={query} onChange={(q) => change(() => setQuery(q))} placeholder={language === undefined || known === undefined ? t('words.searchPlain') : t('words.search', { to: t(`lang.${language}`), from: t(`lang.${known}`) })} testID="words-search" />
          <FilterChips mode="single" options={FILTERS.map((id) => ({ id, label: id === 'all' ? t('words.filter.all') : t(`words.filter.${id}`, { n: counts[id] }) }))} selected={[filter]} onChange={(next) => change(() => setFilter(FILTERS.find((f) => f === next[0]) ?? 'all'))} />
          {shown.length === 0 ? (
            <EmptyState icon="search" title={t('words.noMatchTitle')} body={t('words.noMatchBody')} />
          ) : (
            page.groups.map((group) => (
              <ListGroup key={group.title} title={group.title} count={plural(t, 'words.count', group.total)}>
                {group.rows.map((row, i) => {
                  const noun = row.item.kind === 'word' && row.item.pos === 'noun' ? row.item : null
                  const article = noun === null ? null : articleOf(profileOf(row.language), noun)
                  return <Row key={row.id} label={labelTerm(row.item, row.language)} description={describe(row)} last={i === group.rows.length - 1} leading={article === null ? undefined : <GenderBox small article={article} gender={noun?.gender} language={row.language} />} right={<WordRight row={row} />} onPress={() => setSheet(row.id)} testID={`word-${row.id}`} />
                })}
              </ListGroup>
            ))
          )}
          {page.left > 0 ? <Button label={t('words.more', { n: Math.min(page.left, PAGE) })} kind="secondary" onPress={() => setLimit((n) => n + PAGE)} testID="words-more" /> : null}
        </KitScreenScroll>
      )}
    </View>
  )
}
