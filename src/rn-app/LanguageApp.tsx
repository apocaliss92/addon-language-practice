import type { ReactElement } from 'react'
import { AppSections, type KitAppSection } from '@dominevo/viewer-kit'
import { LearnSection } from './LearnSection.js'
import { shownSections, type SectionId } from './model/sections.js'
import { PracticeProvider } from './practice.js'
import { CourseVoice } from './voice.js'
import { DictionarySection } from './dictionary/DictionarySection.js'
import { ReviewScreen } from './review/ReviewScreen.js'
import { SettingsPanel } from './SettingsPanel.js'
import { ReviewLanding } from './today/ReviewLanding.js'
import { TodayScreen } from './today/TodayScreen.js'
import { useAppT } from './use-t.js'

interface Screen {
  readonly icon: string
  readonly render: () => ReactElement
}

/** The screens that exist.  */
const SCREENS: Readonly<Partial<Record<SectionId, Screen>>> = {
  lessons: { icon: 'book-open', render: () => <LearnSection /> },
  today: { icon: 'calendar', render: () => <TodayScreen /> },
  review: { icon: 'repeat', render: () => <ReviewScreen /> },
  dictionary: { icon: 'book-a', render: () => <DictionarySection /> },
}

/**
 * The app's root: the sections that have a screen, in the viewer's own bar, and the Settings entry the kit
 * appends. A section with no screen is not drawn rather than drawn empty (`shownSections`).
 */
export function LanguageApp(): React.JSX.Element {
  const t = useAppT()
  const sections = shownSections({ today: SCREENS.today !== undefined, dictionary: SCREENS.dictionary !== undefined }).flatMap((id): KitAppSection[] => {
    const screen = SCREENS[id]
    return screen === undefined ? [] : [{ id, label: t(`app.sections.${id}`), icon: screen.icon, render: screen.render }]
  })
  return (
    <PracticeProvider>
      <CourseVoice>
        <AppSections sections={sections} initial="lessons" stateKey="language-practice" settings={{ render: () => <SettingsPanel /> }} persistent={<ReviewLanding />} />
      </CourseVoice>
    </PracticeProvider>
  )
}
