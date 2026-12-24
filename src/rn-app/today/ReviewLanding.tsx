import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { logger, useKitLaunchParams } from '@dominevo/viewer-kit'
import { landingOf } from '../model/launch-target.js'
import { usePractice } from '../practice.js'
import { useTheme } from '../theme.js'
import { useVoice } from '../voice.js'
import { ReviewSession } from './ReviewSession.js'
import { useToday } from './use-today.js'

/** `pending`: the app was opened for the review and the course is not known yet. */
type LandingState = 'idle' | 'pending' | 'open'

interface LandedReviewProps {
  readonly open: boolean
  readonly onOpen: () => void
  readonly onLeave: () => void
}

/**
 * The review a reminder asked for. It is decided once the course is known: a course still loading reads as
 * "nothing to review", which it is not. When there really is nothing to review, the app just opens.
 */
function LandedReview({ open, onOpen, onLeave }: LandedReviewProps): React.JSX.Element | null {
  const { colors } = useTheme()
  const { ready, content } = usePractice()
  const { settled } = useVoice()
  const today = useToday()
  const known = ready && content === 'ready' && settled ? today : null
  useEffect(() => {
    if (open || known === null) return
    if (known.firstDay || known.plan.total === 0) {
      logger.info('language-practice', 'the reminder opened the app with nothing to review')
      onLeave()
    } else onOpen()
  }, [open, known, onOpen, onLeave])
  if (!open || today === null) return null
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background }}>
      <ReviewSession today={today} onExit={onLeave} />
    </View>
  )
}

/**
 * A tap on the study reminder opens the app with `review:today`: the day's review is then drawn over whichever
 * section the app was left on, and leaving it shows that section again. The target is applied once per opening
 * (the host hands a new params object at each one); a review already open is left as it is. Opened plainly, this draws nothing and reads nothing.
 */
export function ReviewLanding(): React.JSX.Element | null {
  const params = useKitLaunchParams()
  const [state, setState] = useState<LandingState>('idle')
  // Runs when the params object changes, so once per opening: a repeated tap on a reminder opens the review again.
  useEffect(() => {
    if (landingOf(params['target']) === 'review') setState((now) => (now === 'open' ? now : 'pending'))
  }, [params])
  if (state === 'idle') return null
  return <LandedReview open={state === 'open'} onOpen={() => setState('open')} onLeave={() => setState('idle')} />
}
