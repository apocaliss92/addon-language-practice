import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { SentenceAt } from '../model/stories/reader.js'
import { stopIfCurrent } from '../model/voice/playback.js'
import { useVoice } from '../voice.js'

export interface Reading {
  /** The index of the sentence being read. */
  readonly at: number
  readonly slow: boolean
}

export interface ReadAloud {
  readonly reading: Reading | null
  /** Why the phone stopped by itself: busy with other sound, or it failed. */
  readonly problem: 'busy' | 'error' | null
  /** Reads from sentence `from` to the end of the chapter; again with another pace, it goes on from there. */
  readonly start: (from: number, slow: boolean) => void
  readonly stop: () => void
}

/**
 * Reads a chapter with the phone's own voice, a sentence at a time, so the screen knows which one is being
 * read. Another play in the app ends it (one thing plays at a time), and so does leaving the chapter.
 */
export function useReadAloud(sentences: readonly SentenceAt[], onSentence: (at: number) => void): ReadAloud {
  const { speak, stopSpeaking, playback } = useVoice()
  const key = useId()
  /** The run in charge: an answer that comes back to an older one is not acted on. */
  const run = useRef(0)
  const [reading, setReading] = useState<Reading | null>(null)
  const [problem, setProblem] = useState<ReadAloud['problem']>(null)

  useEffect(
    () => () => {
      run.current += 1
      stopIfCurrent(playback, key, stopSpeaking)
    },
    [playback, key, stopSpeaking],
  )

  const start = useCallback(
    (from: number, slow: boolean): void => {
      run.current += 1
      const mine = run.current
      setProblem(null)
      const read = async (): Promise<void> => {
        for (const [at, { text }] of sentences.entries()) {
          if (at < from) continue
          setReading({ at, slow })
          onSentence(at)
          const status = await speak(text, { place: 'story.sentence', slow, key })
          if (run.current !== mine) return
          if (status === 'done') continue
          setProblem(status === 'stopped' ? null : status)
          break
        }
        setReading(null)
      }
      void read()
    },
    [sentences, onSentence, speak, key],
  )

  const stop = useCallback((): void => {
    run.current += 1
    stopSpeaking()
    setReading(null)
  }, [stopSpeaking])

  return { reading, problem, start, stop }
}
