import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { logger, useKitLaunchParams } from '@dominevo/viewer-kit'
import { landingOf, type Landing } from '../model/launch-target.js'
import { usePractice, type Practice } from '../practice.js'
import { useTheme } from '../theme.js'
import { useVoice } from '../voice.js'
import { ReviewSession } from './ReviewSession.js'
import { useToday } from './use-today.js'

/** `pending`: the app was opened for the review and the course is not known yet. */
type LandingState = { readonly kind: 'idle' } | { readonly kind: 'pending' | 'open'; readonly landing: Landing }
const IDLE: LandingState = { kind: 'idle' }

/** Whether what the app holds is of the pair it is on now: just after a change it still has the course and the progress of the other. */
function holdsItsPair({ pair, progress, modules, comparedPair }: Practice): boolean {
  return pair !== null && progress?.pair === pair && comparedPair === pair && modules.some((m) => `${m.from}-${m.to}` === pair)
}

interface LandedReviewProps {
  /** The pair the reminder asked about; null when it does not say. */
  readonly asked: string | null
  readonly open: boolean
  readonly onOpen: () => void
  readonly onLeave: () => void
}

/**
 * The review a reminder asked for. It is decided once the course is known: a course still loading reads as
 * "nothing to review", which it is not. When there really is nothing to review, the app just opens. A reminder about
 * another pair than the app is on moves the app to it first, as choosing it in the app does.
 */
function LandedReview({ asked, open, onOpen, onLeave }: LandedReviewProps): React.JSX.Element | null {
  const { colors } = useTheme()
  const practice = usePractice()
  const { ready, content, pair, pairs, choosePair } = practice
  const moved = useRef(false)
  const { settled } = useVoice()
  const today = useToday()
  // A pair the hub does not have any more leaves the app on its own.
  const toMove = !open && !moved.current && ready && asked !== null && asked !== pair && pairs.includes(asked)
  useEffect(() => {
    if (!toMove || asked === null) return
    moved.current = true
    choosePair(asked)
  }, [toMove, asked, choosePair])
  const known = ready && content === 'ready' && settled && !toMove && (!moved.current || holdsItsPair(practice)) ? today : null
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
 * A tap on the study reminder opens the app with `review:today@<pair>`: the day's review is then drawn over whichever
 * section the app was left on, and leaving it shows that section again. The target is applied once per opening
 * (the host hands a new params object at each one); a review already open is left as it is. Opened plainly, this draws nothing and reads nothing.
 */
export function ReviewLanding(): React.JSX.Element | null {
  const params = useKitLaunchParams()
  const [state, setState] = useState<LandingState>(IDLE)
  // Runs when the params object changes, so once per opening: a repeated tap on a reminder opens the review again.
  useEffect(() => {
    const landing = landingOf(params['target'])
    if (landing !== null) setState((now) => (now.kind === 'open' ? now : { kind: 'pending', landing }))
  }, [params])
  if (state.kind === 'idle') return null
  const { landing } = state
  return <LandedReview key={landing.pair ?? ''} asked={landing.pair} open={state.kind === 'open'} onOpen={() => setState({ kind: 'open', landing })} onLeave={() => setState(IDLE)} />
}
