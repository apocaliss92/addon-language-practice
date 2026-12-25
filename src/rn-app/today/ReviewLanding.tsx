import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { logger, useKitLaunchParams } from '@dominevo/viewer-kit'
import { landingOf, type Landing } from '../model/launch-target.js'
import { PracticeProvider, usePractice, type Practice } from '../practice.js'
import { useTheme } from '../theme.js'
import { CourseVoice, useVoice } from '../voice.js'
import { ReviewSession } from './ReviewSession.js'
import { useToday } from './use-today.js'

/** `pending`: the app was opened for the review and the course is not known yet. */
type LandingState = { readonly kind: 'idle' } | { readonly kind: 'pending' | 'open'; readonly landing: Landing }
const IDLE: LandingState = { kind: 'idle' }

/** Whether the course and the progress held are both of the pair in use: just after a change they are still of the other. */
function holdsItsPair({ pair, progress, modules }: Practice): boolean {
  return pair !== null && progress?.pair === pair && modules.some((m) => `${m.from}-${m.to}` === pair)
}

interface LandedReviewProps {
  /** Drawn on a provider of its own, for a pair the app is not on. */
  readonly apart: boolean
  readonly open: boolean
  readonly onOpen: () => void
  readonly onLeave: () => void
}

/**
 * The review a reminder asked for, of the pair of the provider above it. It is decided once the course is known: a
 * course still loading reads as "nothing to review", which it is not. When there really is nothing to review, the app just opens.
 */
function LandedReview({ apart, open, onOpen, onLeave }: LandedReviewProps): React.JSX.Element | null {
  const { colors } = useTheme()
  const practice = usePractice()
  const { ready, content, pair, comparedPair } = practice
  const { settled } = useVoice()
  const today = useToday()
  const holds = holdsItsPair(practice)
  // A pair the app is not on is often new to this phone, and looks empty until the hub was asked.
  const known = ready && content === 'ready' && settled && holds && (!apart || comparedPair === pair) ? today : null
  // Nobody is shown the course of a pair apart, so nobody can ask for it again: it is given up, and said.
  const unread = apart && !open && content !== 'ready' && content !== 'loading'
  useEffect(() => {
    if (unread) {
      logger.warn('language-practice', `the review a reminder asked for cannot be opened: the course of ${pair ?? 'no pair'} is ${content}`)
      onLeave()
      return
    }
    if (open || known === null) return
    if (known.firstDay || known.plan.total === 0) {
      logger.info('language-practice', 'the reminder opened the app with nothing to review')
      onLeave()
    } else onOpen()
  }, [unread, pair, content, open, known, onOpen, onLeave])
  if (!open || today === null || !holds) return null
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background }}>
      <ReviewSession today={today} onExit={onLeave} />
    </View>
  )
}

/**
 * The review of the pair the reminder asked about. When the app is on another one, it stands on a provider and a voice of
 * its own: the app keeps its pair, and what is open below (a lesson, a placement test, a review) stays as it was.
 * A reminder that names no pair, or one the hub has no more, is about the pair the app is on.
 */
function AskedReview({ asked, ...review }: Omit<LandedReviewProps, 'apart'> & { readonly asked: string | null }): React.JSX.Element {
  const { pair, pairs } = usePractice()
  if (asked === null || asked === pair || !pairs.includes(asked)) return <LandedReview apart={false} {...review} />
  return (
    <PracticeProvider only={asked}>
      <CourseVoice>
        <LandedReview apart {...review} />
      </CourseVoice>
    </PracticeProvider>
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
  return <AskedReview key={landing.pair ?? ''} asked={landing.pair} open={state.kind === 'open'} onOpen={() => setState({ kind: 'open', landing })} onLeave={() => setState(IDLE)} />
}
