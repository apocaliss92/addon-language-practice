/** The forms the build writes out for a verb beyond the indicative: Konjunktiv I, Konjunktiv II, declined participles (planning#1396). */
import { describe, expect, it } from 'vitest'
import type { Verb } from '../../shared/content/item.js'
import { germanForms, type FormTag } from '../german/forms.js'

const verb = (term: string, patch: Partial<Verb> = {}): Verb => ({ id: 'x', kind: 'word', pos: 'verb', term, meaning: 'x', level: 'B2', examples: [{ text: 'x', translation: 'x' }], ...patch })

const SEIN = verb('sein', { present: { ich: 'bin', du: 'bist', er: 'ist', wir: 'sind', ihr: 'seid', sie: 'sind' }, preterite: 'war', participle: 'gewesen' })
const HABEN = verb('haben', { present: { du: 'hast', er: 'hat' }, preterite: 'hatte', participle: 'gehabt' })
const WERDEN = verb('werden', { present: { du: 'wirst', er: 'wird' }, preterite: 'wurde', participle: 'geworden' })
const KOENNEN = verb('können', { present: { ich: 'kann', du: 'kannst', er: 'kann', wir: 'können', ihr: 'könnt', sie: 'können' }, preterite: 'konnte', participle: 'gekonnt' })
const WISSEN = verb('wissen', { present: { ich: 'weiß', du: 'weißt', er: 'weiß', ihr: 'wisst' }, preterite: 'wusste', participle: 'gewusst' })
const KOMMEN = verb('kommen', { preterite: 'kam', participle: 'gekommen' })
const NEHMEN = verb('nehmen', { present: { du: 'nimmst', er: 'nimmt' }, preterite: 'nahm', participle: 'genommen' })
const VEROEFFENTLICHEN = verb('veröffentlichen', { preterite: 'veröffentlichte', participle: 'veröffentlicht' })
const ANKOMMEN = verb('ankommen', { separable: true, preterite: 'kam an', participle: 'angekommen' })

/** The tags a word is a form of the verb under; `null` for a form that waits for no point; empty when it is no form of it. */
const tagsOf = (item: Verb, word: string): readonly (FormTag | null)[] => germanForms(item).filter((f) => f.text === word).map((f) => f.tag ?? null)
const every = (item: Verb, tag: FormTag, words: readonly string[]): void => {
  for (const word of words) expect(tagsOf(item, word), word).toContain(tag)
}
const none = (item: Verb, words: readonly string[]): void => {
  for (const word of words) expect(tagsOf(item, word), word).toEqual([])
}

describe('Konjunktiv I', () => {
  it('has the whole of sein, and the third person of the others on the stem of the infinitive', () => {
    every(SEIN, 'konjunktiv-1-forms', ['sei', 'seiest', 'seist', 'seien', 'seiet'])
    every(HABEN, 'konjunktiv-1-forms', ['habe', 'habest', 'habet'])
    every(WERDEN, 'konjunktiv-1-forms', ['werde'])
    every(WISSEN, 'konjunktiv-1-forms', ['wisse'])
    every(NEHMEN, 'konjunktiv-1-forms', ['nehme'])
    every(verb('tun', { present: { er: 'tut' }, preterite: 'tat', participle: 'getan' }), 'konjunktiv-1-forms', ['tue'])
  })

  it('writes both spellings of a verb in -eln, and no -est or -et for -eln and -ern', () => {
    const handeln = verb('handeln', { preterite: 'handelte', participle: 'gehandelt' })
    every(handeln, 'konjunktiv-1-forms', ['handle', 'handele'])
    none(handeln, ['handelet', 'handelest'])
    every(verb('fordern', { preterite: 'forderte', participle: 'gefordert' }), 'konjunktiv-1-forms', ['fordere'])
  })

  it('never changes the vowel, and does not take the ending of the indicative', () => {
    none(NEHMEN, ['nimme', 'nehmte'])
    none(KOMMEN, ['kommte', 'kömme'])
    none(HABEN, ['hate', 'häbe'])
  })

  it('is not taken for the present: "könne" and "wisse" wait for the point, "seie" is no word', () => {
    expect(tagsOf(KOENNEN, 'könne')).toEqual(['konjunktiv-1-forms'])
    expect(tagsOf(WISSEN, 'wisse')).toEqual(['konjunktiv-1-forms'])
    none(SEIN, ['seie'])
    none(NEHMEN, ['nehmst'])
  })

  it('stands apart from its prefix, or in one word at the end of the clause', () => {
    expect(germanForms(ANKOMMEN)).toContainEqual({ text: 'komme', noun: false, tag: 'konjunktiv-1-forms', prefix: 'an' })
    every(ANKOMMEN, 'konjunktiv-1-forms', ['ankomme'])
  })
})

describe('Konjunktiv II, which takes the place of a Konjunktiv I that looks like the indicative', () => {
  it('puts the umlaut and the ending on a strong preterite', () => {
    every(KOMMEN, 'konjunktiv-strong-forms', ['käme', 'kämen', 'kämest', 'kämet'])
    every(NEHMEN, 'konjunktiv-strong-forms', ['nähmen'])
    every(SEIN, 'konjunktiv-strong-forms', ['wäre', 'wären', 'wärt'])
    every(verb('gehen', { preterite: 'ging', participle: 'gegangen' }), 'konjunktiv-strong-forms', ['ginge', 'gingen'])
    every(verb('lassen', { present: { er: 'lässt' }, preterite: 'ließ', participle: 'gelassen' }), 'konjunktiv-strong-forms', ['ließe', 'ließen'])
    every(ANKOMMEN, 'konjunktiv-strong-forms', ['ankämen'])
  })

  it('knows the mixed verbs, each under the point that teaches it', () => {
    every(HABEN, 'konjunktiv-haette', ['hätte', 'hätten'])
    every(WERDEN, 'konjunktiv-wuerde', ['würde', 'würden'])
    every(KOENNEN, 'konjunktiv-koennte', ['könnte', 'könnten'])
    every(WISSEN, 'konjunktiv-strong-forms', ['wüsste', 'wüssten'])
    every(verb('kennen', { preterite: 'kannte', participle: 'gekannt' }), 'konjunktiv-strong-forms', ['kennte'])
    every(verb('verbringen', { preterite: 'verbrachte', participle: 'verbracht' }), 'konjunktiv-strong-forms', ['verbrächte'])
  })

  it('knows the verbs with a vowel of their own', () => {
    every(verb('verstehen', { preterite: 'verstand', participle: 'verstanden' }), 'konjunktiv-strong-forms', ['verstünde', 'verstände'])
    every(verb('helfen', { present: { er: 'hilft' }, preterite: 'half', participle: 'geholfen' }), 'konjunktiv-strong-forms', ['hülfe'])
    const sterben = verb('sterben', { present: { er: 'stirbt' }, preterite: 'starb', participle: 'gestorben' })
    every(sterben, 'konjunktiv-strong-forms', ['stürbe'])
    none(sterben, ['stärbe'])
  })

  it('refuses the preterite with a bare ending, and the umlaut on a regular verb', () => {
    none(KOMMEN, ['kame', 'kämte'])
    none(NEHMEN, ['nahme'])
    none(verb('machen', { preterite: 'machte', participle: 'gemacht' }), ['mächte', 'mächten'])
    none(verb('sollen', { present: { ich: 'soll', er: 'soll' }, preterite: 'sollte', participle: 'gesollt' }), ['söllte'])
  })
})

describe('participles before a noun', () => {
  it('declines the participle of the past', () => {
    every(VEROEFFENTLICHEN, 'participle-past-adjective', ['veröffentlichte', 'veröffentlichten', 'veröffentlichter', 'veröffentlichtes', 'veröffentlichtem'])
    every(ANKOMMEN, 'participle-past-adjective', ['angekommene', 'angekommenen'])
  })

  it('builds the participle of the present on the infinitive, and declines it', () => {
    every(verb('arbeiten', { preterite: 'arbeitete', participle: 'gearbeitet' }), 'participle-present-adjective', ['arbeitend', 'arbeitende', 'arbeitenden', 'arbeitendem'])
    every(ANKOMMEN, 'participle-present-adjective', ['ankommende'])
    every(verb('wandern', { preterite: 'wanderte', participle: 'gewandert' }), 'participle-present-adjective', ['wandernde'])
    every(verb('tun', { preterite: 'tat', participle: 'getan' }), 'participle-present-adjective', ['tuende'])
  })

  it('refuses a wrong stem or ending', () => {
    none(VEROEFFENTLICHEN, ['geveröffentlichte', 'veröffentlichtene', 'veröffentlichtend'])
    none(KOMMEN, ['gekommte', 'gekommende', 'kommendene', 'gekommenens'])
    none(ANKOMMEN, ['angekommte', 'kommendean'])
  })

  it('makes none of a modal verb, or of sein', () => {
    none(KOENNEN, ['könnend', 'könnende', 'gekonnte'])
    none(SEIN, ['seind', 'seinde'])
  })
})
