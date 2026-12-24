import type { LessonItem } from '../../shared/content-schema.js'
import { splitPair } from '../../shared/content/common.js'
import { articleOf, profileOf } from '../../shared/languages/index.js'
import { Row } from '../kit.js'
import { labelTerm } from '../model/level-flow.js'
import { pluralShown, verbForms } from '../model/review/words.js'
import { itemSpeechOf } from '../model/voice/listen-text.js'
import { GenderBox } from '../review/GenderBox.js'
import { ListGroup } from '../review/ListGroup.js'
import { useAppT } from '../use-t.js'
import { ListenButton } from '../voice/ListenButton.js'

/** The new words of a chapter, as the word list of the review draws them. */
export function StoryWords({ pair, words }: { readonly pair: string; readonly words: readonly LessonItem[] }): React.JSX.Element | null {
  const t = useAppT()
  const language = splitPair(pair)?.to
  if (words.length === 0 || language === undefined) return null
  return (
    <ListGroup title={t('stories.words')} testID="story-words">
      {words.map((item, i) => {
        const noun = item.kind === 'word' && item.pos === 'noun' ? item : null
        const article = noun === null ? null : articleOf(profileOf(language), noun)
        const forms = pluralShown(item, language) ?? verbForms(item)
        return (
          <Row
            key={item.id}
            label={labelTerm(item, language)}
            description={forms === null ? item.meaning : `${item.meaning} · ${forms}`}
            leading={article === null ? undefined : <GenderBox small article={article} gender={noun?.gender} language={language} />}
            right={<ListenButton text={itemSpeechOf(item, language)} place="story.word" />}
            last={i === words.length - 1}
            testID={`story-word-${item.id}`}
          />
        )
      })}
    </ListGroup>
  )
}
