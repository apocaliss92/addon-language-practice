import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The screens here are drawn by the host and there is no renderer in this suite, so what a screen hands to the model
 * behind it is pinned on its source: each line below is a wire that, cut, was a bug the logic specs cannot see.
 */
const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the spoken exercise is tied to its listening guard', () => {
  const speak = source('../player/SpeakBody.tsx')
  it('opens the guard for the exercise on screen and closes it, cancelling the microphone only when a try was waiting', () => {
    expect(speak).toContain('current.open(exerciseId)')
    expect(speak).toMatch(/if \(current\.close\(\)\) cancelListening\(\)/)
    expect(speak).toMatch(/\}, \[exerciseId, cancelListening\]\)/)
  })
  it('takes the ticket before it uses what the phone heard', () => {
    const begin = speak.indexOf('guard.current.begin()')
    const take = speak.indexOf('if (!guard.current.take(ticket)) return')
    const heard = speak.indexOf('onHeard(')
    expect(begin).toBeGreaterThan(-1)
    expect(take).toBeGreaterThan(begin)
    expect(heard).toBeGreaterThan(take)
  })
  it('is given the id of the exercise by the stage, so another exercise never reuses a stale try', () => {
    expect(source('../player/ExerciseStage.tsx')).toMatch(/<SpeakBody\s+exerciseId=\{exercise\.id\}/)
  })
})

describe('the extra lesson waits for the phone', () => {
  it('draws the player only after voice.settled', () => {
    const extra = source('../extra-lesson.tsx')
    const wait = extra.indexOf('if (!voice.settled)')
    const player = extra.indexOf('<ExercisePlayer')
    expect(wait).toBeGreaterThan(-1)
    expect(player).toBeGreaterThan(wait)
  })
})

describe('the errors screen asks for the spine and shows its failure', () => {
  const errors = source('../review/ErrorsScreen.tsx')
  it('reads the spine with its failure and retry, and offers the retry', () => {
    expect(errors).toContain('useGrammarSpine()')
    expect(errors).toContain('onPress={retrySpine}')
    expect(errors).toContain("t('errors.spineFailed')")
  })
  it('hands the labels to the topics', () => {
    expect(errors).toMatch(/lessons: lessonFactsOf\(modules\),\s+spine,/)
  })
})

describe('the course picker never waits for a voice nobody asked for', () => {
  it('derives settled from the tag too', () => {
    expect(source('../voice.tsx')).toContain('isVoiceSettled(tag, status)')
  })
})

describe('the first-day and empty Today screens carry the tab name', () => {
  const today = source('../today/TodayScreen.tsx')
  it('wraps both empty states in the Today header', () => {
    expect(today).toContain("title={t('app.sections.today')}")
    expect(today.match(/<TodayFrame>/g)?.length).toBe(2)
  })
})

describe('the voice screen says "no speech" once', () => {
  it('has no note card repeating the subtitle', () => {
    expect(source('../voice/VoiceScreen.tsx')).not.toContain('voice.body.no-speech')
  })
})

describe('the dictionary is wired as the operator decided', () => {
  const card = source('../today/CardStep.tsx')
  const sheet = source('../dictionary/WordSheet.tsx')
  const page = source('../dictionary/WordPage.tsx')
  const parts = source('../dictionary/WordParts.tsx')
  const screen = source('../dictionary/DictionaryScreen.tsx')
  const today = source('../today/use-today.ts')

  it('warns of a false friend on a review card after the answer only', () => {
    const turned = card.indexOf('{shown ? (\n            <View style={{ gap: spacing.lg }}>')
    const front = card.indexOf("t('card.front'")
    const warning = card.indexOf('<FalseFriendNotice')
    expect(turned).toBeGreaterThan(-1)
    expect(warning).toBeGreaterThan(turned)
    expect(warning).toBeLessThan(front)
    expect(card.match(/<FalseFriendNotice/g)).toHaveLength(1)
  })

  it('takes a word out of review on the full page only, after a confirmation', () => {
    expect(page).toContain('<ReviewControl page={page} canRemove />')
    expect(sheet).toContain('<ReviewControl page={page} canRemove={false} />')
    expect(parts).toMatch(/canRemove && state\.removable \?/)
    const asked = parts.indexOf('void confirm(')
    const removed = parts.indexOf('removeDictionaryWord(p, page.id, now)')
    expect(asked).toBeGreaterThan(-1)
    expect(removed).toBeGreaterThan(asked)
  })

  it('offers to add a word only where the hub gave a card for it', () => {
    expect(parts).toContain("if (state.kind === 'none') return null")
  })

  it('credits the source under every list and page that shows its data', () => {
    expect(page).toContain('<CreditLine source={page.credit}')
    expect(screen).toMatch(/credited \? <CreditLine source="wikdict"/)
  })

  it('asks the hub nothing while offline and searches the phone instead, saying so', () => {
    expect(screen).toContain("t(online ? 'dict.failed' : 'dict.offline')")
    expect(screen).toContain('searchPhone(words, typing, course.learned, query)')
  })

  it('gives the dictionary words in review their cards in the daily plan', () => {
    expect(today).toContain('...dictionaryCards(progress, learned, wordLevel)')
  })
})
