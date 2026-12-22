import { Text, View } from 'react-native'
import { EmptyState, JobProgress, KitScreenScroll, MenuRow, ScreenToolbar, Section, ToggleRow, useKitTheme } from '@dominevo/viewer-kit'
import { levelBytes, levelIdOf, type CatalogLevel } from '../shared/content-schema.js'
import { pairLabel } from './LearnSection.js'
import { formatBytes } from './model/format.js'
import { usePractice } from './practice.js'
import { Note } from './ui.js'
import { useAppT } from './use-t.js'

/** Downloads: the catalog of language modules with each one's size up front; a downloaded module works offline. */
export function DownloadsSection(): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing } = useKitTheme()
  const practice = usePractice()
  const { catalog, modules, jobs } = practice

  if (!practice.ready) return <EmptyState icon="download" title={t('common.loading')} />
  if (catalog === null) {
    return practice.catalogError === null ? (
      <EmptyState icon="download" title={t('common.loading')} />
    ) : (
      <EmptyState icon="wifi-off" tone="danger" title={t('downloads.unreachableTitle')} body={t('downloads.unreachableBody')} action={{ label: t('common.retry'), onPress: () => void practice.refreshCatalog() }} />
    )
  }

  const pairs = [...new Set(catalog.levels.map((m) => m.pair))]
  const onDevice = (entry: CatalogLevel): string | undefined => modules.find((m) => m.id === levelIdOf(entry.pair, entry.level))?.version
  const used = catalog.levels.filter((m) => onDevice(m) !== undefined).reduce((sum, m) => sum + levelBytes(m), 0)

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('downloads.title')} subtitle={t('downloads.used', { size: formatBytes(used) })} actions={[{ id: 'refresh', icon: 'refresh', label: t('downloads.refresh'), onPress: () => void practice.refreshCatalog() }]} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        {practice.catalogError === null ? null : <Note>{t('downloads.offlineCatalog')}</Note>}
        {pairs.map((pair) => (
          <Section key={pair} title={pairLabel(pair, t)}>
            {catalog.levels
              .filter((m) => m.pair === pair)
              .map((entry) => {
                const id = levelIdOf(entry.pair, entry.level)
                const bytes = levelBytes(entry)
                const have = onDevice(entry)
                const job = jobs[id]
                const busy = job?.kind === 'running'
                const outdated = have !== undefined && have !== entry.version
                return (
                  <View key={id}>
                    <MenuRow
                      label={`${entry.level} · ${entry.title}`}
                      icon={have === undefined ? 'download' : 'check'}
                      disabled={busy}
                      destructive={have !== undefined && !outdated}
                      onPress={() => (have !== undefined && !outdated ? void practice.remove(entry) : void practice.download(entry))}
                      trailing={
                        <Text style={{ color: colors.foregroundMuted }}>
                          {busy ? t('downloads.downloading') : have === undefined ? formatBytes(bytes) : outdated ? t('downloads.update', { size: formatBytes(bytes) }) : t('downloads.remove', { size: formatBytes(bytes) })}
                        </Text>
                      }
                      testID={`module-${id}`}
                    />
                    {job === undefined || job.kind === 'succeeded' ? null : <JobProgress title={t('downloads.job', { title: entry.title })} state={job} onRetry={() => void practice.download(entry)} />}
                    <Note>{t('downloads.contents', { units: entry.units.length, lessons: entry.units.reduce((n, u) => n + u.lessons, 0), words: entry.units.reduce((n, u) => n + u.items, 0) })}</Note>
                  </View>
                )
              })}
          </Section>
        ))}
        <Section>
          <ToggleRow label={t('downloads.wifiOnly')} description={t('downloads.wifiOnlyHint')} value={practice.wifiOnly} onValueChange={practice.setWifiOnly} last />
        </Section>
      </KitScreenScroll>
    </View>
  )
}
