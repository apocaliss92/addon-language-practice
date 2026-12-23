import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import { EmptyState, FilterChips, KitScreenScroll, ScreenToolbar, SearchField, SegmentedTabs } from '@dominevo/viewer-kit'
import type { Idiom, Language } from '../../shared/content-schema.js'
import type { FalseFriend, SearchHit } from '../../shared/dictionary/schema.js'
import { profileOf } from '../../shared/languages/index.js'
import type { Progress } from '../../shared/progress.js'
import { Button, Row } from '../kit.js'
import { emptyReasonOf, normaliseQuery, searchPhone, studiedWords, type PhoneWord } from '../model/dictionary/search.js'
import { filterFriends, isHitInReview } from '../model/dictionary/word-state.js'
import { filterIdioms, idiomRows } from '../model/review/idiom-list.js'
import { Notice } from '../path/Notice.js'
import { plural } from '../plural.js'
import { GenderBox } from '../review/GenderBox.js'
import { IdiomDetail } from '../review/IdiomDetail.js'
import { IdiomRight } from '../review/IdiomsScreen.js'
import { ListGroup } from '../review/ListGroup.js'
import { useIdiomDecks } from '../review/use-idiom-decks.js'
import { useTheme } from '../theme.js'
import type { TodayData } from '../today/use-today.js'
import { useAppT } from '../use-t.js'
import { SourcesScreen } from './SourcesScreen.js'
import { useDictionarySearch, useFalseFriends, useOnline, usePhoneWords, type DictionaryPair } from './use-dictionary.js'
import { WordPage } from './WordPage.js'
import { CreditLine } from './WordParts.js'

const PAGE = 40
const FILTERS = ['all', 'studied', 'idioms', 'friends'] as const
type Filter = (typeof FILTERS)[number]

type Opened = { readonly kind: 'word'; readonly id: string } | { readonly kind: 'idiom'; readonly idiom: Idiom } | { readonly kind: 'sources' }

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

/** The rows of a list of words: the article of a noun in its gender box, the word, what it means (and why it was found, for a form), its level and review mark. */
function HitRows({ hits, typed, progress, onOpen }: HitRowsProps): React.JSX.Element {
  const t = useAppT()
  return (
    <>
      {hits.map((hit, i) => {
        const gender = hit.genders[0]
        const article = hit.pos === 'noun' && gender !== undefined ? profileOf(hit.lang).articleFor(hit.head, gender) : null
        const description = hit.match === 'form' ? t('dict.hit.form', { typed, gloss: hit.gloss }) : hit.archaic === true ? t('dict.hit.archaic', { gloss: hit.gloss }) : hit.gloss
        return <Row key={hit.id} label={hit.head} description={description} leading={article === null ? undefined : <GenderBox small article={article} gender={gender} language={hit.lang} />} right={<HitRight hit={hit} progress={progress} />} onPress={() => onOpen(hit.id)} last={i === hits.length - 1} testID={`dict-hit-${hit.id}`} />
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
 * search is said: a dictionary not installed or unreadable, a form it does not know, no connection (then
 * the words of the phone answer).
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
  const [opened, setOpened] = useState<Opened | null>(null)
  const query = normaliseQuery(text)
  const typing = lang === course.known ? course.known : course.learned
  const search = useDictionarySearch(filter === 'all' && query !== null ? { pair: course.pair, lang: typing, q: query } : null, online)
  const words = usePhoneWords(course.learned)
  const decks = useIdiomDecks(today.pair)
  const friends = useFalseFriends()
  const idioms = useMemo(() => idiomRows(decks.idioms, progress), [decks.idioms, progress])
  const openWord = (id: string): void => setOpened({ kind: 'word', id })
  const openIdiom = (id: string): void => {
    const idiom = decks.idioms.find((i) => i.id === id)
    if (idiom !== undefined) setOpened({ kind: 'idiom', idiom })
  }
  const change = (next: () => void): void => {
    next()
    setLimit(PAGE)
  }

  if (opened?.kind === 'word') return <WordPage id={opened.id} onBack={() => setOpened(null)} onIdiom={openIdiom} />
  if (opened?.kind === 'idiom') return <IdiomDetail idiom={opened.idiom} today={today} onBack={() => setOpened(null)} />
  if (opened?.kind === 'sources') return <SourcesScreen onBack={() => setOpened(null)} />

  const language = t(`lang.${typing}`)
  const idiomList = (q: string): React.JSX.Element[] =>
    filterIdioms(idioms, null, q).groups.map((group) => (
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

  const all = (): React.JSX.Element => {
    if (query === null) return <EmptyState icon="search" title={t('dict.emptyTitle')} body={t(course.learned === 'de' ? 'dict.emptyBody.de' : 'dict.emptyBody', { a: t(`lang.${course.learned}`), b: t(`lang.${course.known}`) })} />
    const state = search.state
    const found = idiomList(query)
    if (!online || state.kind === 'failed') {
      const hits = searchPhone(words, typing, course.learned, query)
      return (
        <>
          <Notice icon="wifi-off" text={t(online ? 'dict.failed' : 'dict.offline')} testID="dict-phone-only" />
          {online ? <Button label={t('common.retry')} kind="secondary" onPress={search.retry} testID="dict-retry" /> : null}
          {phoneList(hits, found.length > 0 ? <></> : <EmptyState icon="wifi-off" title={t('dict.phoneNoneTitle')} body={t('dict.phoneNoneBody')} />)}
          {found}
        </>
      )
    }
    if (state.kind !== 'answered' || state.request.q !== query || state.request.lang !== typing) return <EmptyState icon="search" title={t('dict.searching')} />
    const reason = emptyReasonOf(state.pack, state.inflected)
    const credited = state.hits.some((hit) => hit.source === 'wikdict')
    return (
      <>
        {state.pack !== 'ready' && (state.hits.length > 0 || found.length > 0) ? <Notice icon="info" text={t(`dict.notice.pack-${state.pack}`, { language })} testID={`dict-pack-${state.pack}`} /> : null}
        {state.hits.length === 0 ? (
          found.length > 0 ? null : (
            <EmptyState icon={reason === 'pack-damaged' ? 'triangle-alert' : 'search'} title={t(`dict.none.${reason}.title`)} body={t(`dict.none.${reason}.body`, { language })} />
          )
        ) : (
          <ListGroup title={t('dict.group.words')} testID="dict-words">
            <HitRows hits={state.hits} typed={query} progress={progress} onOpen={openWord} />
          </ListGroup>
        )}
        {state.more === 'failed' ? <Notice icon="wifi-off" text={t('dict.moreFailed')} testID="dict-more-failed" /> : null}
        {state.nextOffset === null ? null : <Button label={t('dict.more')} kind="secondary" busy={state.more === 'loading'} onPress={search.more} testID="dict-more" />}
        {found}
        {credited ? <CreditLine source="wikdict" onSources={() => setOpened({ kind: 'sources' })} /> : null}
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
    if (decks.state === 'loading') return <EmptyState icon="quote" title={t('idioms.loadingTitle')} body={t('idioms.loadingBody')} />
    if (decks.state === 'failed') return <EmptyState icon="wifi-off" tone="danger" title={t('idioms.failedTitle')} body={t('idioms.failedBody')} action={{ label: t('common.retry'), onPress: decks.retry }} />
    if (decks.state === 'empty') return <EmptyState icon="quote" title={t('idioms.emptyTitle')} body={t('idioms.emptyBody')} />
    const found = idiomList(query ?? '')
    return found.length === 0 ? <EmptyState icon="search" title={t('idioms.noMatchTitle')} body={t('idioms.noMatchBody')} /> : <>{found}</>
  }

  const friendRow = (entry: FalseFriend, last: boolean): React.JSX.Element => (
    <Row
      key={entry.id}
      label={entry.word}
      description={t(entry.doubt === true ? 'dict.friends.rowDoubt' : 'dict.friends.row', { means: entry.means, looksLike: entry.looksLike })}
      last={last}
      onPress={() => {
        // A false friend carries no word id: its word is looked up, in the learned language.
        change(() => {
          setLang(course.learned)
          setFilter('all')
          setText(entry.word)
        })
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
      </KitScreenScroll>
    </View>
  )
}
