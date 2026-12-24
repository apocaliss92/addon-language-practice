import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Where the play button is, pinned on the sources (no renderer in this suite): every place that shows a word or a sentence
 * of the learned language has the one shared button, and no exercise lets the right form be heard before the answer.
 */
const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('the one play button', () => {
  const button = source('../voice/ListenButton.tsx')
  it('has a 44 point target, an icon and a spoken label, and turns into stop while it plays', () => {
    expect(button).toContain('export const LISTEN_TARGET = 44')
    expect(button).toContain('width: LISTEN_TARGET, height: LISTEN_TARGET')
    expect(button).toContain("accessibilityLabel={t(playing ? 'listen.stop' : 'listen.play')}")
    expect(button).toContain("name={playing ? 'square' : 'volume-2'}")
  })
  it('draws nothing on a phone with no voice, never a dead button', () => {
    expect(button).toContain("if (!caps.speak || text.trim() === '') return null")
  })
  it('ends its own play when it leaves the screen: the cleanup of an effect, nothing on mount', () => {
    expect(button).toContain('useEffect(() => () => stopIfCurrent(playback, key, stopSpeaking), [playback, key, stopSpeaking])')
  })
  it('a sample that fails says so on its own row, and every sample reports how it ended', () => {
    const list = source('../voice/VoiceList.tsx')
    expect(list.match(/onStatus=\{heard\(/g)).toHaveLength(2)
    expect(list).toContain("failed.includes(row) ? t('voice.list.sampleFailed') : text")
    expect(button).toContain('.then((status) => onStatus?.(status))')
  })
  it('plays through the shared playback, so starting one ends the other', () => {
    expect(button).toContain('playback.current() === key')
    expect(button).toContain('void speak(text, { place, key')
  })
  it('is the only component that draws a play button outside the listening exercises', () => {
    const own = new Set(['ListenButton.tsx', 'SpeakerControls.tsx', 'SpeakBody.tsx'])
    const dirs = ['../player/', '../review/', '../today/', '../path/', '../voice/', '../stories/']
    const strays = dirs.flatMap((dir) =>
      readdirSync(new URL(dir, import.meta.url))
        .filter((name) => name.endsWith('.tsx') && !own.has(name))
        .filter((name) => /\bspeak\(/.test(source(`${dir}${name}`))),
    )
    expect(strays).toEqual([])
  })
})

describe('every place with a text of the learned language has the button', () => {
  const places: readonly (readonly [string, readonly string[]])[] = [
    ['../path/LessonIntro.tsx', ['intro.example']],
    ['../player/LessonResult.tsx', ['result.row']],
    ['../player/FeedbackPanel.tsx', ['feedback']],
    ['../player/MatchBody.tsx', ['exercise.match']],
    ['../today/CardStep.tsx', ['card.word', 'card.plural', 'card.example']],
    ['../today/IdiomOfDay.tsx', ['today.idiom']],
    ['../review/WordsScreen.tsx', ['words.row']],
    ['../review/ErrorsScreen.tsx', ['errors.rule']],
    ['../review/MistakeLine.tsx', ['errors.mistake']],
    ['../review/IdiomsScreen.tsx', ['idioms.row']],
    ['../review/IdiomDetail.tsx', ['idiom.term', 'idiom.example']],
    ['../voice/VoiceList.tsx', ['settings.sample']],
    ['../stories/StoryWords.tsx', ['story.word']],
  ]
  it.each(places)('%s', (path, names) => {
    const text = source(path)
    expect(text).toMatch(/<Listen(Button|Line)\b/)
    for (const name of names) expect(text).toContain(name)
  })
})

describe('hearing never gives the answer away', () => {
  const stage = source('../player/ExerciseStage.tsx')
  it('reads before the answer only what the prompt model allows, and the right form only in the feedback', () => {
    expect(stage).toContain('const heard = promptSpeechOf(exercise)')
    expect(stage.match(/answerSpeechOf\(/g)).toHaveLength(1)
    expect(stage).toContain('<FeedbackPanel feedback={checked.feedback} speech={answerSpeechOf(exercise, language, itemOf)} />')
  })
  it('puts the button of the feedback beside the text it reads: next to the right form only when that IS the text, else on a line that writes it', () => {
    const panel = source('../player/FeedbackPanel.tsx')
    expect(panel).toContain('{speech === feedback.answer ? play : null}')
    expect(panel).toMatch(/speech === null \|\| speech === feedback\.answer \? null : \(\s*<View testID="feedback-spoken"[^>]*>\s*<Text[^>]*>\{speech\}<\/Text>\s*\{play\}/)
  })
  it('tells a learned-language option of a choice from the items of the course, in the result and in the mistakes', () => {
    expect(source('../player/LessonResult.tsx')).toContain('resultEntries(result.review, mistakes, genderLabel, useLearned())')
    expect(source('../review/ErrorsScreen.tsx')).toContain('speech={spokenFormOf(row.exercise, learned)}')
  })
  it('lists the words of the pairs only once they are checked, and never on a tile', () => {
    const match = source('../player/MatchBody.tsx')
    expect(match).toMatch(/\{checked \? \(\s*<ListGroup title=\{t\('listen\.words'\)\}/)
    expect(match.match(/<ListenButton/g)).toHaveLength(1)
  })
  it('keeps the answer tiles of a reorder and the options of a pick free of buttons', () => {
    expect(source('../player/ReorderBody.tsx')).not.toContain('Listen')
    expect(source('../player/PickBody.tsx')).not.toContain('Listen')
  })
  it('reads a card only on its back', () => {
    const card = source('../today/CardStep.tsx')
    const shown = card.indexOf('{shown ?')
    expect(shown).toBeGreaterThan(-1)
    expect(card.indexOf('<ListenLine')).toBeGreaterThan(shown)
  })
  it('never reads the wrong answer of a mistake', () => {
    expect(source('../review/MistakeLine.tsx')).not.toMatch(/text=\{wrong\}/)
  })
})

describe('the idiom card of today', () => {
  it('keeps its play button outside the pressable card, so reading the idiom does not open it', () => {
    const card = source('../today/IdiomOfDay.tsx')
    expect(card.indexOf('</Pressable>')).toBeLessThan(card.indexOf('<ListenButton'))
  })
})

describe('the voice list in the settings', () => {
  const list = source('../voice/VoiceList.tsx')
  it('plays a sample with the voice of its row, and picks only from the row', () => {
    expect(list).toContain('voiceId={row.voice.id}')
    expect(list).toContain('onPress={() => choose(row.voice.id)}')
    expect(list).toContain('onPress={() => choose(null)}')
  })
  it('marks the instant pick for the save-discard rule', () => {
    expect(list.match(/\/\/ save-discard:/g)).toHaveLength(2)
  })
  it('folds the synthetic voices and says when a chosen voice is gone', () => {
    expect(list).toMatch(/collapsible defaultCollapsed=/)
    expect(list).toContain("resolved.fallback === null ? null : <Notice")
  })
  it('is drawn only when the phone can speak, so the install steps keep the no-voice case', () => {
    expect(source('../voice/VoiceScreen.tsx')).toContain('{language !== null && voice.caps.speak ? <VoiceList language={language} /> : null}')
  })
})

describe('the logs of the voice', () => {
  it('carry the length of a text and never the text', () => {
    const provider = source('../voice.tsx')
    expect(provider).toMatch(/logger\.info\(NAMESPACE, 'play', \{[^}]*length[^}]*\}\)/)
    expect(provider).not.toMatch(/logger\.(info|warn)\([^)]*\btext\b/)
    expect(source('../model/voice/engine.ts')).toMatch(/length: text\.length/)
  })
  it('say which voices were found and which one is used', () => {
    const hook = source('../voice/use-voice-list.ts')
    for (const message of ['voices found for the language', 'voice chosen', 'voice fallback']) expect(hook).toContain(message)
  })
})
