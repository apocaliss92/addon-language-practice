import { Text, View } from 'react-native'
import { EmptyState, KitScreenScroll, ScreenToolbar } from '@dominevo/viewer-kit'
import { DICTIONARY_SOURCES, type DictionarySource } from '../../shared/dictionary/sources.js'
import { Button, Row } from '../kit.js'
import { Notice } from '../path/Notice.js'
import { ListGroup } from '../review/ListGroup.js'
import { usePushedScreen } from '../pushed-screen.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { useSources } from './use-dictionary.js'

function Fact({ title, text }: { readonly title: string; readonly text: string }): React.JSX.Element {
  const { colors, spacing, typography } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md }}>{title}</Text>
      <Text selectable style={{ color: colors.foreground, fontSize: typography.size.lg }}>{text}</Text>
    </View>
  )
}

function SourceCard({ source }: { readonly source: DictionarySource }): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, radius, typography } = useTheme()
  return (
    <View testID={`source-${source.id}`} style={{ gap: spacing.xl, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      <Text style={{ color: colors.foreground, fontSize: typography.size.lg, fontWeight: typography.weight.bold }}>{source.name}</Text>
      <Text selectable style={{ color: colors.foreground, fontSize: typography.size.lg }}>{source.credit}</Text>
      <Fact title={t('sources.site')} text={source.url} />
      <Fact title={t('sources.origin')} text={source.origin} />
      <Fact title={t('sources.licence')} text={`${source.licenceName} (${source.licence})\n${source.licenceUrl}`} />
      <Fact title={t('sources.changes')} text={source.changes} />
    </View>
  )
}

/**
 * Where the dictionary's data comes from and under which licence: the sources and the dictionaries installed
 * on this hub (`dictionary/sources`). When the hub does not answer, the sources the app itself knows are
 * shown, and it is said that the list of installed dictionaries is missing.
 */
export function SourcesScreen({ onBack }: { readonly onBack: () => void }): React.JSX.Element {
  const t = useAppT()
  const { spacing } = useTheme()
  const { load, retry } = useSources()
  usePushedScreen(true, onBack)
  const sources = load.kind === 'ready' ? load.reply.sources : DICTIONARY_SOURCES
  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('sources.title')} onBack={onBack} />
      {load.kind === 'loading' ? (
        <EmptyState icon="scale" title={t('sources.loadingTitle')} />
      ) : (
        <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
          <Notice icon="info" text={t('sources.own')} />
          {load.kind === 'failed' ? (
            <View testID="sources-phone" style={{ gap: spacing.md }}>
              <Notice icon="wifi-off" text={t('sources.phone')} />
              <Button label={t('common.retry')} kind="secondary" onPress={retry} testID="sources-retry" />
            </View>
          ) : null}
          {sources.map((source) => (
            <SourceCard key={source.id} source={source} />
          ))}
          {load.kind !== 'ready' ? null : load.reply.packs.length === 0 ? (
            <Notice icon="info" text={t('sources.noPacks')} testID="sources-no-packs" />
          ) : (
            <ListGroup title={t('sources.packs')} testID="sources-packs">
              {load.reply.packs.map((pack, i) => (
                <Row key={`${pack.head}-${pack.target}`} label={t('sources.pack', { head: t(`lang.${pack.head}`), target: t(`lang.${pack.target}`) })} description={t(`sources.packValue.${pack.entries === 1 ? 'one' : 'other'}`, { n: pack.entries, date: pack.sourceDate })} value={sources.find((s) => s.id === pack.source)?.name ?? pack.source} last={i === load.reply.packs.length - 1} />
              ))}
            </ListGroup>
          )}
        </KitScreenScroll>
      )}
    </View>
  )
}
