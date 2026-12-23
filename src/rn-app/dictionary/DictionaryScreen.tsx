import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, FilterChips, KitScreenScroll, ScreenToolbar, SearchField, SegmentedTabs } from '@dominevo/viewer-kit'
import type { Idiom, Language, Level } from '../../shared/content-schema.js'
import type { FalseFriendEntry, SearchHit } from '../../shared/dictionary/schema.js'
import { profileOf } from '../../shared/languages/index.js'
import type { Progress } from '../../shared/progress.js'
import { Button, Row } from '../kit.js'
import { normaliseQuery, searchPhone, studiedWords, type PhoneWord } from '../model/dictionary/search.js'
import { packCardOf } from '../model/dictionary/pack-card.js'
import { allViewOf, friendTargetOf, hitDescriptionOf, idiomsViewOf } from '../model/dictionary/view.js'
import { filterFriends, isHitInReview } from '../model/dictionary/word-state.js'
import { filterIdioms, idiomLevels, idiomRows } from '../model/review/idiom-list.js'
import { Notice } from '../path/Notice.js'
import { plural } from '../plural.js'
import { GenderBox } from '../review/GenderBox.js'
import { IdiomDetail } from '../review/IdiomDetail.js'
import { IdiomRight } from '../review/IdiomsScreen.js'
import { ListGroup } from '../review/ListGroup.js'
import { useIdiomDecks } from '../review/use-idiom-decks.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppLanguage, useAppT } from '../use-t.js'
import { PackCard } from './PackCard.js'
import { SourcesScreen } from './SourcesScreen.js'
import { useDictionarySearch, useFalseFriends, useOnline, usePhoneWords, type DictionaryPair } from './use-dictionary.js'
import { WordPage } from './WordPage.js'
import { usePackDownload } from './use-pack-download.js'
import { CreditLine } from './WordParts.js'

const PAGE = 40
const FILTERS = ['all', 'studied', 'idioms', 'friends'] as const
type Filter = (typeof FILTERS)[number]

type Opened = { readonly kind: 'word'; readonly id: string; readonly kept: string | null } | { readonly kind: 'idiom'; readonly idiom: Idiom } | { readonly kind: 'sources' }

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** The right of a word's row: its level, and whether it is already in review. */
function HitRight({ hit, progress }: { readonly hit: Omit<SearchHit, 'match'>; readonly progress: Progress }): React.JSX.Element | null {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const inReview = isHitInReview(progress, hit)
  if (hit.level === null && !inReview) return null
  return (
    <View style={{ alignItems: 'flex-end', gap: spacing.sm }}>
      {hit.level === null ? null : <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.lg, fontWeight: typography.weight.medium }}>{hit.level}</Text>}
      {inReview ? <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{t('dict.hit.inReview')}</Text> : null}
    </View>
  )
}

interface HitRowsProps {
  readonly hits: readonly (Omit<SearchHit, 'match'> & { readonly match?: SearchHit['match'] })[]
  readonly typed: string
  readonly progress: Progress
  readonly onOpen: (id: string) => void
}

/** The rows of a list of words: the article of a noun in its gender box, the word, what it means and why it was found (`hitDescriptionOf`), its level and review mark. */
function HitRows({ hits, typed, progress, onOpen }: HitRowsProps): React.JSX.Element {
  const t = useAppT()
  return (
    <>
      {hits.map((hit, i) => {
        const gender = hit.genders[0]
        const article = hit.pos === 'noun' && gender !== undefined ? profileOf(hit.lang).articleFor(hit.head, gender) : null
        return <Row key={hit.id} label={hit.head} description={hitDescriptionOf(hit, typed, t)} leading={article === null ? undefined : <GenderBox small article={article} gender={gender} language={hit.lang} />} right={<HitRight hit={hit} progress={progress} />} onPress={() => onOpen(hit.id)} last={i === hits.length - 1} testID={`dict-hit-${hit.id}`} />
      })}
    </>
  )
}

export interface DictionaryScreenProps {
  readonly today: TodayData
  readonly course: DictionaryPair
}

/**
 * The Dictionary: one field, the language typed in chosen by the learner, over the hub's dictionary (our
 * reviewed words first, then the installed one) and our idioms and false friends. What the hub could not
 * search is said: a dictionary not installed or unreadable, a form it does not know, no connection, a hub
 * that does not answer or refuses the query (then the words of the phone answer), idioms that could not be
 * read (`allViewOf`, `idiomsViewOf`). On a hub with no full dictionary "Tutto" offers its download, which a
 * person starts and the hub runs (`PackCard`). The way to the sources is at the foot of every list.
 */
export function DictionaryScreen({ today, course }: DictionaryScreenProps): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const progress = today.progress
  const online = useOnline()
  const [text, setText] = useState('')
  const [lang, setLang] = useState<Language>(course.learned)
  const [filter, setFilter] = useState<Filter>('all')
  const [limit, setLimit] = useState(PAGE)
  const [level, setLevel] = useState<Level | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)
  const query = normaliseQuery(text)
  const typing = lang === course.known ? course.known : course.learned
  const download = usePackDownload(course.pair, online)
  const packCard = packCardOf(download.status, useAppLanguage())
  const search = useDictionarySearch(filter === 'all' && query !== null ? { pair: course.pair, lang: typing, q: query } : null, online, download.changes)
  const words = usePhoneWords(course.learned)
  const decks = useIdiomDecks(today.pair)
  const friends = useFalseFriends()
  const idioms = useMemo(() => idiomRows(decks.idioms, progress), [decks.idioms, progress])
  const openWord = (id: string, kept: string | null = null): void => setOpened({ kind: 'word', id, kept })
  const openIdiom = (id: string): void => {
    const idiom = decks.idioms.find((i) => i.id === id)
    if (idiom !== undefined) setOpened({ kind: 'idiom', idiom })
  }
  const change = (next: () => void): void => {
    next()
    setLimit(PAGE)
  }
  /** Looks a word up, in the learned language: what a row does when no page can be opened for it. */
  const lookUp = (word: string): void => {
    setOpened(null)
    change(() => {
      setLang(course.learned)
      setFilter('all')
      setText(word)
    })
  }

  if (opened?.kind === 'word') return <WordPage id={opened.id} onBack={() => setOpened(null)} onIdiom={openIdiom} {...(opened.kept === null ? {} : { kept: { word: opened.kept, onGone: lookUp } })} />
  if (opened?.kind === 'idiom') return <IdiomDetail idiom={opened.idiom} today={today} onBack={() => setOpened(null)} />
  if (opened?.kind === 'sources') return <SourcesScreen onBack={() => setOpened(null)} download={download} />

  const language = t(`lang.${typing}`)
  const idiomList = (q: string, of: Level | null): React.JSX.Element[] =>
    filterIdioms(idioms, of, q).groups.map((group) => (
      <ListGroup key={group.title} title={filter === 'idioms' ? group.title : `${t('dict.group.idioms')} · ${group.title}`} count={String(group.rows.length)}>
        {group.rows.map((row, i) => (
          <Row key={row.id} label={row.idiom.term} description={row.idiom.meaning} last={i === group.rows.length - 1} right={<IdiomRight row={row} />} onPress={() => setOpened({ kind: 'idiom', idiom: row.idiom })} testID={`dict-idiom-${row.id}`} />
        ))}
      </ListGroup>
    ))

  const phoneList = (list: readonly PhoneWord[] | readonly SearchHit[], none: React.JSX.Element): React.JSX.Element => {
    if (list.length === 0) return none
    const shown = list.slice(0, limit)
    return (
      <>
        <ListGroup title={t('dict.group.words')} count={String(list.length)} testID="dict-words">
          <HitRows hits={shown} typed={query ?? ''} progress={progress} onOpen={openWord} />
        </ListGroup>
        {list.length > limit ? <Button label={t('dict.more')} kind="secondary" onPress={() => setLimit((n) => n + PAGE)} testID="dict-more" /> : null}
      </>
    )
  }

  const viaPhone = filter === 'all' && query !== null && (!online || search.state.kind === 'failed')
  const phoneHits = viaPhone ? searchPhone(words, typing, course.learned, query) : []
  const found = filter === 'all' && query !== null ? idiomList(query, null) : []
  const view = allViewOf({ query, typing, online, search: search.state, phoneHits: phoneHits.length, idioms: { state: decks.state, failed: decks.failed, found: found.length } })
  const credited = filter === 'all' && view.kind === 'results' && view.credited

  const all = (): React.JSX.Element => {
    if (view.kind === 'prompt') return <EmptyState icon="search" title={t('dict.emptyTitle')} body={t(course.learned === 'de' ? 'dict.emptyBody.de' : 'dict.emptyBody', { a: t(`lang.${course.learned}`), b: t(`lang.${course.known}`) })} />
    if (view.kind === 'searching') return <EmptyState icon="search" title={t('dict.searching')} />
    const state = search.state
    const empty = view.empty
    return (
      <>
        {view.from === 'hub' ? null : <Notice icon="wifi-off" text={t(`dict.from.${view.from}`)} testID={`dict-phone-${view.from}`} />}
        {view.retry ? <Button label={t('common.retry')} kind="secondary" onPress={search.retry} testID="dict-retry" /> : null}
        {view.pack === null ? null : <Notice icon="info" text={t(`dict.notice.pack-${view.pack}`, { language })} testID={`dict-pack-${view.pack}`} />}
        {view.idioms?.kind === 'failed' ? (
          <View style={{ gap: spacing.md }}>
            <Notice icon="wifi-off" text={t('dict.idioms.failed')} testID="dict-idioms-failed" />
            <Button label={t('common.retry')} kind="secondary" onPress={decks.retry} testID="dict-idioms-retry" />
          </View>
        ) : null}
        {view.idioms?.kind === 'partial' ? <Notice icon="wifi-off" text={t('dict.idioms.partial', { levels: view.idioms.levels.join(', ') })} testID="dict-idioms-partial" /> : null}
        {empty === null ? null : empty === 'phone' ? (
          <EmptyState icon="wifi-off" title={t('dict.phoneNoneTitle')} body={t('dict.phoneNoneBody')} />
        ) : (
          <EmptyState icon={empty === 'pack-damaged' ? 'triangle-alert' : 'search'} title={t(`dict.none.${empty}.title`)} body={t(`dict.none.${empty}.body`, { language })} />
        )}
        {!view.words ? null : state.kind !== 'answered' || view.from !== 'hub' ? (
          phoneList(phoneHits, <></>)
        ) : (
          <>
            <ListGroup title={t('dict.group.words')} testID="dict-words">
              <HitRows hits={state.hits} typed={query ?? ''} progress={progress} onOpen={openWord} />
            </ListGroup>
            {state.more === 'failed' ? <Notice icon="wifi-off" text={t('dict.moreFailed')} testID="dict-more-failed" /> : null}
            {state.nextOffset === null ? null : <Button label={t('dict.more')} kind="secondary" busy={state.more === 'loading'} onPress={search.more} testID="dict-more" />}
          </>
        )}
        {found}
      </>
    )
  }

  const studied = (): React.JSX.Element => {
    const mine = studiedWords(words, progress)
    if (mine.length === 0) return <EmptyState icon="library" title={t('dict.studied.emptyTitle')} body={t('dict.studied.emptyBody')} />
    const list = query === null ? mine : searchPhone(mine, typing, course.learned, query)
    return phoneList(list, <EmptyState icon="search" title={t('dict.studied.noMatchTitle')} body={t('dict.studied.noMatchBody')} />)
  }

  const idiomsOnly = (): React.JSX.Element => {
    const list = idiomList(query ?? '', level)
    const shown = idiomsViewOf({ state: decks.state, failed: decks.failed, found: list.length }, idiomLevels(idioms))
    if (shown.kind === 'loading') return <EmptyState icon="quote" title={t('idioms.loadingTitle')} body={t('idioms.loadingBody')} />
    if (shown.kind === 'failed') return <EmptyState icon="wifi-off" tone="danger" title={t('idioms.failedTitle')} body={t('idioms.failedBody')} action={{ label: t('common.retry'), onPress: decks.retry }} />
    if (shown.kind === 'empty') return <EmptyState icon="quote" title={t('idioms.emptyTitle')} body={t('idioms.emptyBody')} />
    const levels = shown.levels
    return (
      <>
        {shown.partial === null ? null : <Notice icon="wifi-off" text={t('idioms.partial', { levels: shown.partial.join(', ') })} testID="idioms-partial" />}
        {levels.length === 0 ? null : (
          <View style={{ flexGrow: 0 }}>
            <FilterChips mode="single" options={[{ id: 'all', label: t('idioms.filter.all') }, ...levels.map((l) => ({ id: l, label: l }))]} selected={[level ?? 'all']} onChange={(next) => change(() => setLevel(levels.find((l) => l === next[0]) ?? null))} />
          </View>
        )}
        {shown.none ? <EmptyState icon="search" title={t('idioms.noMatchTitle')} body={t('idioms.noMatchBody')} /> : list}
      </>
    )
  }

  const friendRow = (entry: FalseFriendEntry, last: boolean): React.JSX.Element => (
    <Row
      key={entry.id}
      label={entry.word}
      description={t(entry.doubt === true ? 'dict.friends.rowDoubt' : 'dict.friends.row', { means: entry.means, looksLike: entry.looksLike })}
      last={last}
      onPress={() => {
        const target = friendTargetOf(entry)
        // No dictionary on this hub has a page for the word, or the page it had is gone: the word is looked up.
        if (target.kind === 'word') openWord(target.id, entry.word)
        else lookUp(target.text)
      }}
      testID={`dict-friend-${entry.id}`}
    />
  )

  const friendsOnly = (): React.JSX.Element => {
    if (friends.state === 'loading') return <EmptyState icon="triangle-alert" title={t('dict.friends.loadingTitle')} />
    if (friends.state === 'failed') return <EmptyState icon="wifi-off" tone="danger" title={t('dict.friends.failedTitle')} body={t('dict.friends.failedBody')} action={{ label: t('common.retry'), onPress: friends.retry }} />
    if (friends.entries.length === 0) return <EmptyState icon="triangle-alert" title={t('dict.friends.emptyTitle')} body={t('dict.friends.emptyBody')} />
    const list = filterFriends(friends.entries, query ?? '')
    if (list.length === 0) return <EmptyState icon="search" title={t('dict.friends.noMatchTitle')} body={t('dict.friends.noMatchBody')} />
    return (
      <>
        <Notice icon="triangle-alert" text={t('dict.friends.intro', { known: t(`lang.${course.known}`) })} />
        <ListGroup title={t('dict.filter.friends')} count={String(list.length)} testID="dict-friends">
          {list.map((entry, i) => friendRow(entry, i === list.length - 1))}
        </ListGroup>
      </>
    )
  }

  const subtitle = filter === 'idioms' && (decks.state === 'ready' || decks.state === 'partial') ? plural(t, 'idioms.count', idioms.length) : filter === 'friends' && (friends.state === 'ready' || friends.state === 'kept') ? plural(t, 'dict.friends.count', friends.entries.length) : undefined
  const body = filter === 'all' ? all() : filter === 'studied' ? studied() : filter === 'idioms' ? idiomsOnly() : friendsOnly()
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('app.sections.dictionary')} {...(subtitle === undefined ? {} : { subtitle })} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        <SearchField value={text} onChange={(next) => change(() => setText(next))} placeholder={t('dict.search', { language })} testID="dict-search" />
        <View accessibilityLabel={t('dict.language')}>
          <SegmentedTabs options={[course.learned, course.known].map((id) => ({ id, label: capital(t(`lang.${id}`)) }))} value={typing} onChange={(next) => change(() => setLang(next === course.known ? course.known : course.learned))} />
        </View>
        {/* The chips scroll sideways; the wrapper keeps their row from taking the room an empty state leaves. */}
        <View style={{ flexGrow: 0 }}>
          <FilterChips mode="single" options={FILTERS.map((id) => ({ id, label: t(`dict.filter.${id}`) }))} selected={[filter]} onChange={(next) => change(() => setFilter(FILTERS.find((f) => f === next[0]) ?? 'all'))} />
        </View>
        {body}
        {filter === 'all' && packCard !== null ? <PackCard card={packCard} download={download} /> : null}
        <CreditLine source={credited ? 'wikdict' : null} onSources={() => setOpened({ kind: 'sources' })} />
      </KitScreenScroll>
    </View>
  )
}
