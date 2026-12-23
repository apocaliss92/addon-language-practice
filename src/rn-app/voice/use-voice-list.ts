import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { logger, useKitStorage, type KitSpeechOutput } from '@dominevo/viewer-kit'
import { choiceKey, parseChoice, rankVoices, resolveVoice, voicesSignature, type ResolvedVoice, type VoiceRow } from '../model/voice/voices.js'

const NAMESPACE = 'language-practice'

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** The phone's voices for the language of the course, and the one the learner chose on this phone. */
export interface VoiceList {
  /** Best first. Empty until the phone answered, and on a phone that lists none. */
  readonly rows: readonly VoiceRow[]
  /** The phone has answered with its voices. */
  readonly listed: boolean
  /** The chosen voice id as stored, or null for automatic. */
  readonly choice: string | null
  /** The voice the app speaks with, and whether a chosen one had to be given up. */
  readonly resolved: ResolvedVoice
  /** Choose a voice for the whole app on this phone; null is automatic. */
  readonly choose: (voiceId: string | null) => void
}

interface Listed {
  readonly tag: string | null
  readonly rows: readonly VoiceRow[]
}

interface Chosen {
  readonly tag: string | null
  readonly choice: string | null
}

/**
 * Reads the phone's voices for `tag` (again when `asked` changes: the screen came back, the learner asked) and the choice
 * kept on this phone, per language. Both belong to THAT tag: another language starts unlisted and automatic.
 */
export function useVoiceList(tag: string | null, voices: KitSpeechOutput['voices'], asked: string): VoiceList {
  const storage = useKitStorage(NAMESPACE)
  const [listed, setListed] = useState<Listed | null>(null)
  const [chosen, setChosen] = useState<Chosen>({ tag: null, choice: null })
  const ready = storage.ready
  const latestVoices = useRef(voices)
  latestVoices.current = voices

  useEffect(() => {
    if (tag === null) return undefined
    let alive = true
    latestVoices.current(tag).then(
      (found) => {
        if (alive) setListed({ tag, rows: rankVoices(found, tag) })
      },
      (error: unknown) => {
        logger.warn(NAMESPACE, 'the phone could not list its voices', { language: tag, reason: messageOf(error) })
        if (alive) setListed({ tag, rows: [] })
      },
    )
    return () => {
      alive = false
    }
  }, [tag, asked])

  useEffect(() => {
    if (!ready || tag === null) return undefined
    let alive = true
    storage.getItem(choiceKey(tag)).then(
      (stored) => {
        // A voice chosen before this read came back is newer than what was stored.
        if (alive) setChosen((now) => (now.tag === tag ? now : { tag, choice: parseChoice(stored) }))
      },
      (error: unknown) => logger.warn(NAMESPACE, 'could not read the chosen voice', { language: tag, reason: messageOf(error) }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tag])

  const mine = listed !== null && listed.tag === tag
  const rows = mine ? listed.rows : NO_ROWS
  const choice = chosen.tag === tag ? chosen.choice : null
  const resolved = useMemo(() => resolveVoice(choice, rows, mine), [choice, rows, mine])

  // The list is logged when it changes, not at every render: how many voices, which ids, of which kinds.
  const signature = mine ? voicesSignature(rows) : null
  useEffect(() => {
    if (signature === null || tag === null) return
    logger.info(NAMESPACE, 'voices found for the language', { language: tag, count: rows.length, voices: rows.map((row) => ({ id: row.voice.id, kind: row.kind, language: row.voice.language })) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tag, signature])

  const { mode, voiceId, fallback } = resolved
  useEffect(() => {
    if (!mine || tag === null) return
    logger.info(NAMESPACE, 'voice chosen', { language: tag, mode, voiceId })
    if (fallback !== null) logger.warn(NAMESPACE, 'voice fallback', { language: tag, reason: fallback.reason, wanted: fallback.wanted, voiceId })
  }, [mine, tag, mode, voiceId, fallback])

  const choose = useCallback(
    (next: string | null): void => {
      if (tag === null) return
      setChosen({ tag, choice: next })
      const saved = next === null ? storage.removeItem(choiceKey(tag)) : storage.setItem(choiceKey(tag), next)
      saved.catch((error: unknown) => logger.warn(NAMESPACE, 'could not save the chosen voice', { language: tag, reason: messageOf(error) }))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tag, storage.ready],
  )
  return useMemo(() => ({ rows, listed: mine, choice, resolved, choose }), [rows, mine, choice, resolved, choose])
}

const NO_ROWS: readonly VoiceRow[] = []
