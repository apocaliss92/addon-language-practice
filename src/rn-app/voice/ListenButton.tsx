import { useEffect, useId, useSyncExternalStore, type ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { Icon, type SpeakStatus } from '@dominevo/viewer-kit'
import { useTheme } from '../theme.js'
import { useAppT } from '../use-t.js'
import { stopIfCurrent } from '../model/voice/playback.js'
import { useVoice } from '../voice.js'

/** The side of the touch target, in points: the smallest a finger hits reliably. */
export const LISTEN_TARGET = 44
/** The side of the disc drawn inside the target. */
const DISC = 36

export interface ListenButtonProps {
  /** The text of the learned language the phone reads. Never a text of the learner's own language. */
  readonly text: string
  /** Where in the app the button is (`words.row`, `card.example`): it goes to the log with each play. */
  readonly place: string
  /** Read with THIS voice and not the app's: a sample in the settings. */
  readonly voiceId?: string
  /** Told how each play of this button ended, for a place that shows a play that failed (a sample). */
  readonly onStatus?: (status: SpeakStatus) => void
  readonly testID?: string
}

/**
 * The one play button of the app: the phone reads `text` in the learned language, with the voice chosen in the settings.
 * While it reads, the same button stops it; starting another one ends this one, so one thing plays at a time. On a phone
 * with no voice for the language it draws nothing, never a dead button. It is a button of its own inside a row that can
 * be pressed: the press plays and does not open the row.
 */
export function ListenButton({ text, place, voiceId, onStatus, testID }: ListenButtonProps): React.JSX.Element | null {
  const t = useAppT()
  const { colors, radius, typography } = useTheme()
  const { caps, playback, speak, stopSpeaking } = useVoice()
  const key = useId()
  const playing = useSyncExternalStore(playback.subscribe, () => playback.current() === key)
  // The button leaving the screen (a list scrolled away, the next exercise) ends what it was reading.
  useEffect(() => () => stopIfCurrent(playback, key, stopSpeaking), [playback, key, stopSpeaking])
  if (!caps.speak || text.trim() === '') return null
  const press = (): void => {
    if (playing) stopSpeaking()
    else void speak(text, { place, key, ...(voiceId === undefined ? {} : { voiceId }) }).then((status) => onStatus?.(status))
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(playing ? 'listen.stop' : 'listen.play')}
      onPress={press}
      {...(testID === undefined ? {} : { testID })}
      style={{ width: LISTEN_TARGET, height: LISTEN_TARGET, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: DISC, height: DISC, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}>
        <Icon name={playing ? 'square' : 'volume-2'} size={typography.size.xl} color={playing ? colors.primary : colors.foreground} />
      </View>
    </Pressable>
  )
}

export interface ListenLineProps extends ListenButtonProps {
  /** The text the button reads, as the screen writes it. */
  readonly children: ReactNode
  /** A long text keeps the button at its first line. Default: the middle of the line. */
  readonly top?: boolean
}

/** A text of the learned language with its play button at the end of the line: the text takes the room, the button keeps its size. */
export function ListenLine({ children, text, place, testID, top = false }: ListenLineProps): React.JSX.Element {
  const { spacing } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: top ? 'flex-start' : 'center', gap: spacing.md }}>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      <ListenButton text={text} place={place} {...(testID === undefined ? {} : { testID })} />
    </View>
  )
}
