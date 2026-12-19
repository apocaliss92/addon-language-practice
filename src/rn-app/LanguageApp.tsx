import { AppSections, type KitAppSection } from '@dominevo/viewer-kit'
import { DownloadsSection } from './DownloadsSection.js'
import { LearnSection } from './LearnSection.js'
import { MoreSection } from './MoreSection.js'
import { PracticeProvider } from './practice.js'
import { ReviewSection } from './ReviewSection.js'
import { SettingsPanel } from './SettingsPanel.js'
import { useAppT } from './use-t.js'

/** The app's root: four sections in the viewer's own bar (Learn, Review, Downloads, More) and the Settings entry the kit appends. */
export function LanguageApp(): React.JSX.Element {
  const t = useAppT()
  const sections: readonly KitAppSection[] = [
    { id: 'learn', label: t('app.sections.learn'), icon: 'book-open', render: () => <LearnSection /> },
    { id: 'review', label: t('app.sections.review'), icon: 'layers', render: () => <ReviewSection /> },
    { id: 'downloads', label: t('app.sections.downloads'), icon: 'download', render: () => <DownloadsSection /> },
    { id: 'more', label: t('app.sections.more'), icon: 'sparkles', render: () => <MoreSection /> },
  ]
  return (
    <PracticeProvider>
      <AppSections sections={sections} initial="learn" stateKey="language-practice" settings={{ render: () => <SettingsPanel /> }} />
    </PracticeProvider>
  )
}
