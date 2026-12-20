import { Text, View } from 'react-native'
import { EmptyState, JobProgress, KitScreenScroll, MenuRow, ScreenToolbar, Section, ToggleRow, useKitTheme } from '@dominevo/viewer-kit'
import type { CatalogModule } from '../shared/content-schema.js'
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

  const pairs = [...new Set(catalog.modules.map((m) => `${m.from}-${m.to}`))]
  const onDevice = (entry: CatalogModule): string | undefined => modules.find((m) => m.id === entry.id)?.version
  const used = catalog.modules.filter((m) => onDevice(m) !== undefined).reduce((sum, m) => sum + m.bytes, 0)

  return (
    <View style={{ flex: 1 }}>
      <ScreenToolbar title={t('downloads.title')} subtitle={t('downloads.used', { size: formatBytes(used) })} actions={[{ id: 'refresh', icon: 'refresh', label: t('downloads.refresh'), onPress: () => void practice.refreshCatalog() }]} />
      <KitScreenScroll contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl }}>
        {practice.catalogError === null ? null : <Note>{t('downloads.offlineCatalog')}</Note>}
        {pairs.map((pair) => (
          <Section key={pair} title={pairLabel(pair, t)}>
            {catalog.modules
              .filter((m) => `${m.from}-${m.to}` === pair)
              .map((entry) => {
                const have = onDevice(entry)
                const job = jobs[entry.id]
                const busy = job?.kind === 'running'
                const outdated = have !== undefined && have !== entry.version
                return (
                  <View key={entry.id}>
                    <MenuRow
                      label={`${entry.level} · ${entry.title}`}
                      icon={have === undefined ? 'download' : 'check'}
                      disabled={busy}
                      destructive={have !== undefined && !outdated}
                      onPress={() => (have !== undefined && !outdated ? void practice.remove(entry) : void practice.download(entry))}
                      trailing={
                        <Text style={{ color: colors.foregroundMuted }}>
                          {busy ? t('downloads.downloading') : have === undefined ? formatBytes(entry.bytes) : outdated ? t('downloads.update', { size: formatBytes(entry.bytes) }) : t('downloads.remove', { size: formatBytes(entry.bytes) })}
                        </Text>
                      }
                      testID={`module-${entry.id}`}
                    />
                    {job === undefined || job.kind === 'succeeded' ? null : <JobProgress title={t('downloads.job', { title: entry.title })} state={job} onRetry={() => void practice.download(entry)} />}
                    <Note>{t('downloads.contents', { units: entry.units, lessons: entry.lessons, words: entry.words })}</Note>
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
