import { Fragment, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { Icon } from '@dominevo/viewer-kit'
import type { StoryParagraph as Paragraph } from '../../shared/content-schema.js'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'

/** Lines of a text to read stand further apart than those of a label. */
const LINE = 1.6
/** The height of the "Translation" button: what a finger hits reliably. */
const TARGET = 44

export interface StoryParagraphProps {
  readonly index: number
  readonly paragraph: Paragraph
  /** The sentence the phone is reading, when it is one of this paragraph. */
  readonly reading: number | null
  readonly onHeight: (height: number) => void
}

/** A paragraph in the learned language, and its translation on request under it. */
export function StoryParagraph({ index, paragraph, reading, onHeight }: StoryParagraphProps): React.JSX.Element {
  const t = useAppT()
  const { colors, spacing, typography } = useTheme()
  const [shown, setShown] = useState(false)
  return (
    <View testID={`story-paragraph-${index}`} onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
      <Text style={{ color: colors.foreground, fontSize: typography.size.xl, lineHeight: typography.size.xl * LINE }}>
        {paragraph.map(({ text }, i) => (
          <Fragment key={i}>
            {i === 0 ? '' : ' '}
            <Text {...(reading === i ? { testID: 'story-reading', style: { backgroundColor: colors.primaryFill, color: colors.primaryOn } } : {})}>{text}</Text>
          </Fragment>
        ))}
      </Text>
      {shown ? (
        <Text testID={`story-translation-${index}`} style={{ marginTop: spacing.md, color: colors.foregroundMuted, fontSize: typography.size.lg, lineHeight: typography.size.lg * LINE }}>
          {paragraph.map(({ translation }) => translation).join(' ')}
        </Text>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} onPress={() => setShown(!shown)} testID={`story-translate-${index}`} style={{ alignSelf: 'flex-start', minHeight: TARGET, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={typography.size.lg} color={colors.primary} />
        <Text style={{ color: colors.foregroundMuted, fontSize: typography.size.md, fontWeight: typography.weight.medium }}>{t(shown ? 'stories.hideTranslation' : 'stories.translation')}</Text>
      </Pressable>
    </View>
  )
}
