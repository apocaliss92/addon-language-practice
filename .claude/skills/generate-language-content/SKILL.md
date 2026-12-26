---
name: generate-language-content
description: Use when generating or extending language-practice content - a level or unit for a language pair, idiom decks, the placement test, a new language profile. Covers the v2 schema, the file layout, the ids lock, the validator and the correctness pass.
---

# Generating language-practice content

Content is made **offline, ahead of time**, and is fixed for the user: committed JSON under `content/`, never
edited on a node. (The optional "extra lesson" in the app is a different thing: the hub's LLM at runtime,
`src/hub/extra-lesson.ts`. Do not touch it for this work.) Spec: planning#1396.

## 1. Where content lives

| Path | What |
| --- | --- |
| `content/<pair>/<level>/index.json` | The level, authored: `pair`, `level`, `title`, `version`, `source`, and the units in order (`id`, `title`). Level directory is lower-case (`a1`). |
| `content/<pair>/<level>/<unit>.json` | One unit: its lessons, each with its items and exercises. The file name is the unit id. |
| `content/<pair>/<level>/idioms.json` | The level's idiom deck (optional). |
| `content/<pair>/placement.json` | The placement test of the pair (items of `{ level, exercise }`). |
| `content/<pair>/grammar.json` | The grammar spine of the pair (optional): the ordered grammar points, each with a `tag`, its Italian-side `label` and the tags it `dependsOn`. Content, not code; the syllabus it comes from is in `docs/syllabus/`. |
| `content/<pair>/ids.lock.json` | Every id ever published. Written ONLY by `npm run content:lock -- <pair>`. |
| `content/<pair>/id-map.json` | Only when ids changed: old id to new id (`null` = dropped) for progress already stored. |
| `src/shared/content/*.ts` | **The schema (source of truth)**, split by concern. Read it before writing. |
| `src/shared/languages/*.ts` | One profile per language the learner learns (`de`, `it`, `en`, `nl`). |
| `src/content-build/` | The validator and builder. `src/shared/answer-check.ts` is the real answer checker the validator runs. |

`pair` is `<from>-<to>`: `from` is the language the learner KNOWS (prompts, titles, `canDo`, `grammar`,
`meaning`, `explanation` are written in it); `to` is the language taught (`term`, examples, `answers`,
`spoken`, `phrase`). `en-it` = "I speak English, I learn Italian".

## 2. Schema v2, in brief

- **Strict keys:** every object refuses a key it does not know, so a misspelt optional key is an error that
  names it.
- **Ids:** `^[a-z0-9][a-z0-9-]*$`. A `word` is the lemma slug (`ä`=ae, `ö`=oe, `ü`=ue, `ß`=ss, accents dropped,
  other characters `-`): `hund`, and `<lemma>-<sense>` (`bank-geld`) ONLY when the lemma has several senses
  (at most one sense may keep the bare id; a lemma with ONE sense never carries a suffix: `hund-tier` for a lone
  `Hund` is refused). A phrase or idiom has a free slug. A lesson is a slug, an exercise
  `<lesson>-<slug>` (`placement-<slug>` in the placement test); unique inside the pair. An id never changes its
  lemma and is never reused; a wrong id is moved with a rename (section 3, step 4).
- **Item** (`kind`): `word` (then `pos`), `phrase`, `idiom` (only in the deck). A noun carries `gender` and
  `plural` (text, or `null` when it has none); a verb carries `separable`, `auxiliary`, `participle`,
  `preterite` as the language profile asks from the level on; `illustrable: true` on a concrete noun.
  Optional per language: noun `genitive`, `alsoGender` (a second accepted gender in the same sense, different
  from `gender`), `article` (the article shown, overriding the profile rule: Italian `l'`, `lo`, `il`; the rule
  already gives `l'acqua`, `lo zio`), `pluralOnly: true` (no `gender`, no `plural`, no `alsoGender`, no
  `genitive`, no gender exercise or card, the profile's plural article; an Italian plural-only noun keeps its
  gender because its article depends on it); verb `reflexive: true` and `present` (irregular forms by person,
  persons from the profile); an adjective has its own `pos: adjective` with optional `comparative` and
  `superlative`. `governs` is `{ case, preposition? }` with `case` from the profile's closed set (German:
  accusative, dative, genitive).
  Common: `term` (lemma, no article: the article comes from the gender), `meaning`, `level`, `topics`,
  `register`, `examples` (>= 1), optional `speech`, `contrast`, `governs`.
- **Idiom:** `literal`, `equivalent`, `equivalence` (`same-image|different-image|none`), `register` (required),
  `usage`, `examples` (>= 2), `theme`. `none` means no equivalent.
- **Lesson:** FIXED. `canDo` (what the learner can do afterwards), `topic`, `grammar` (free text for the learner), `grammarTag` (the stable tag of the point, from the spine), `intro` (text and 2-4
  examples), `items`, `exercises` (10 to 14, at least 4 types). No length choice, no parts.
- **Exercise** (`type`): `choice`, `fill`, `translate`, `reorder`, `listening` (hear and pick), `dictation`
  (hear and type), `pronunciation`, `match`, `gender`, `idiom-meaning`, `idiom-complete`, `reading`. Every one
  has `id`, `items` (the items it practises, introduced in this or an earlier lesson), `skill`, `activity`
  (`cards|listening|writing|speaking|idioms|reading`, valid for the type), and a required `explanation`.
  `fill` and `translate` also carry `full` (the whole sentence). Optional on any: `others` (other VALID forms:
  a typo that lands on one is wrong, never "almost"), `distinct` (spellings that fold to an answer but are
  another word: wrong; a `distinct` entry equal to the typed text is wrong even where capitals are a note, so
  `Sie`/`sie` works), `strictAccents` (a warning where the language gives it no effect), `speech`. `reorder`
  may add `orders`: other accepted orders as TILE SEQUENCES (`[["Der","Hund"],...]`), each the same tiles as
  `words`; a second order may differ in the capital of its first word. A `gender` exercise has `answer` and,
  for a noun with `alsoGender`, `alsoAnswer`. The answer checker drops an apostrophe with no space in German
  (`geht's` = `gehts`, also `’`) and keeps it as a space in English and Italian. `grammarTag` is optional on an exercise too: use it only for one that recycles a point other than its lesson's own. `match` and `reading` are in the format and the lesson player has a body for each (`src/rn-app/player/`); neither has been tested on a phone yet, so a lesson still counts its 4 types and 10 exercises without them.
- **Reading is tolerant, writing is strict - from this one definition.** The build refuses an unknown key;
  the phone (`src/shared/content/read.ts`) reads `schemaVersion` first (a newer one is "this needs a newer
  app"), ignores unknown keys, skips an exercise whose `type` it does not know (the lesson is read, and can be
  finished, without it; it is never recorded) and reports a level it cannot read instead of dropping it.
  So a new exercise kind or field is safe to add to the format: older apps keep working. The size and the mix of
  a lesson (10 to 14 exercises, 4 types) are authoring rules the validator reports as `lesson-shape`, not part
  of the format.
- **The id map is content.** `content/<pair>/id-map.json` is served by the hub (`/idmap/<pair>`) and loaded by
  the hub at start and by the phone with the catalog, for every pair: nothing lists pairs in code. A chain of
  renames (`hund`, `hunde`, `hundee`) is followed to its end in one application.
- **Grammar tags: reading is tolerant, writing is strict.** A lesson or exercise may carry any tag the phone has never heard of and still opens. For a pair that has `grammar.json`, the validator requires a tag on every lesson, refuses a tag the spine does not list, refuses a lesson whose tag depends on a point no earlier lesson introduced, and refuses a spine that lists a tag twice or depends on a tag not listed before it. The built level index carries the tag in every lesson header; `catalog.json` lists the spine file in `grammars`, and the hub serves it at `grammar/<pair>`.
- **Unit:** an optional `review` record (`date`, `checker`, `fixed`, `dropped`): the second pass. A pair listed
  in `REVIEW_REQUIRED` (`src/content-build/validate.ts`, today `it-de`) does not ship a unit without it.

## 3. Procedure

1. **Pick the target** and read the neighbouring level of the same pair, so you continue rather than restart.
   `npm run validate:content` shows what exists.
2. **Syllabus first** (committed under `docs/syllabus/` for a whole level; a scratch note for a single unit): the lessons of the unit, each lesson's `canDo`,
   grammar point and 6-12 items. Use the CEFR Companion Volume and language profiles only to decide WHAT to
   cover; **never copy their text**. Only CC-licensed data (for example Tatoeba, CC-BY) may be reused, with
   attribution in the CHANGELOG line.
3. **Write the unit file** and add the unit to `index.json`. Rotate exercise types (section 4). Every
   exercise names its `items` and explains the answer. Vary the position of the right option of a `choice`.
4. **Lock the ids:** `npm run content:lock -- --pair <pair>` records the new ids (named arguments, any order;
   `--key=value` works too). The FIRST lock of a pair is `npm run content:lock -- --pair <pair> --first`;
   without `ids.lock.json` the validator errors and prints it, and `--first` is refused once a lock exists.
   Taking a published id away needs `--remove <id>=<reason>`. Moving a published id keeps the learner's
   progress: `--rename <old>=<new>` writes `renamed` in the lock and `renames` in `id-map.json` (cards
   `<old>:<facet>` follow). The build refuses a vanished id, a changed lemma or a reused id otherwise.
5. **Validate:** `npm run validate:content`. Errors exit 1. The checks are listed in section 5.
6. **Correctness pass** (a second read, a different model or a fresh context, with the schema and this file as
   the only input). For EVERY exercise: the sentence is grammatical and natural (accents, articles, gender,
   case, word order); the answer is the only correct one (or `answers` lists every acceptable variant);
   vocabulary and grammar fit the level; the prompt does not give the answer away. Record the count of fixes
   and dropped exercises in the unit's `review` and in the commit body.
7. **Placement:** when a pair gains a level, add items for it to `placement.json` (4 per level, easy to
   hard; a level passes at 70%). A placement exercise is one exercise with a unique id, not copied from a lesson.
8. **Version and changelog:** bump the level's `version` (patch = fixes, minor = new units, major =
   restructure). One line under `## [Unreleased]` in `CHANGELOG.md`, English, for the operator.
9. **Build once:** `npm run build:content` (writes `dist/content`), then commit explicit paths.

## 4. How to author each type

Typed answers are compared leniently (`answer-check.ts`): case, accents, punctuation and repeated spaces are
ignored in most languages and words and word order are graded; a language profile decides the rest (German
accepts ae/oe/ue/ss for the umlauts and the eszett but not a missing umlaut).

| type | Rules |
| --- | --- |
| `choice` | One right option; plausible, clearly wrong distractors that the checker must not accept. |
| `fill` | Exactly one `___`; `full` is the sentence with the blank filled by the first answer (a trailing "(hint)" is ignored). |
| `translate` | `answers` lists every natural translation; `full` is one of them. |
| `reorder` | `words` are `answer` in another order; only one valid order unless `orders` lists the others. |
| `listening` | `spoken` is the sentence, `options` its meanings in `from`; no audio ships yet, so the app does not show the sentence. |
| `dictation` | `spoken` and `answers` (the transcriptions). |
| `gender` | `noun` (a lemma of the lesson) and the `answer` gender; only for a language whose profile has genders. |
| `idiom-meaning`, `idiom-complete` | Only in a deck's exercises; the idiom must be in the deck. |
| `pronunciation` | `phrase`, `meaning`; self-assessed, no recognition. |

## 5. What `validate:content` checks

Errors (exit 1): the schema of every file; duplicate ids per kind; a unit not listed or listed twice; a lock
that lost an id, changed a lemma or reused a removed id; an id map pointing nowhere or away from a live id; a
noun without gender or plural, a verb without the fields its profile needs; an exercise naming an unknown or
later item; a typed answer the real checker does not accept; a distractor, `others` or `distinct` entry the
checker accepts; `full` that does not match; the answer inside its own prompt; a reorder with two orders; a
gender exercise on a non-noun; an activity not valid for the type; a choice whose right answer sits in one
position in more than half of a unit's choices; a duplicate exercise or item; an item above its level; a `distinct` entry equal to a choice's own options
(without the other form listed); a dictation whose `spoken` is not an accepted answer; a missing
`ids.lock.json`; an id not in the id format; a unit over 110,000 bytes of minified JSON (`unit-size`) or a catalog over 100 KB; a plural-only noun with
a gender exercise; a `governs` case, article form or present person the profile does not know; the answer
inside its prompt as two or more whole words (accents compared exactly); a real person's name;
a sentence over the level's word limit; a real-looking name, an address, an e-mail or a number string; a
missing `review` where the pair requires it.

A schema error in one unit is reported once: the follow-on lock and unit-missing errors are suppressed.

Warnings (printed, exit 0): a one-word answer inside its prompt; a real brand (a short list, matched as a
capitalised whole word; countries, cities and nationalities are allowed); `strictAccents` where it has no
effect; near-duplicate prompts or example sentences; a separable verb with no example
that shows it separated.

Authoring checks (`src/content-build/checks/authoring.ts`), each one a mistake a second reader had to correct by hand:
`item-unpractised` (error: an item a lesson introduces is named by none of its exercises), `fill-hint-is-answer` (error:
the trailing "(hint)" of a fill contains the answer), `item-not-in-exercise` (error, German only: an item an exercise names has
no form in its German text, which is its prompt, right option, answers, tiles or spoken sentence; a wrong option or a word
only the explanation mentions does not count; Konjunktiv I and II count as they are written, umlaut included;
a fixed phrase counts when its verb is conjugated and stands apart, "er trifft heute eine Entscheidung", while its other words must
occur as cited, article included; a verb no lesson teaches alone, like "ergreifen", is listed in `PHRASE_VERBS`), `reorder-tile-punctuation` (error: a tile ends in `. , ; : ! ?`),
`listening-key-unrelated` (warning: the right option shares no word with the translation the course already gives of the spoken
text, or a wrong option is closer to it; the translation comes from an item, its examples, an intro example, a translate,
reorder, match or pronunciation exercise. An option in digits is compared with the digits a match gives; with none, it is
not judged), and `translate-question-mark` (error: a prompt that is a question whose `full` is not, or the reverse).
A `match` lists the learned language on the LEFT.

After moving the options of any `choice` or `listening` exercise, print the key and READ it line by line; the validator
cannot tell a right option from the wrong one when the spoken text has no known translation:

```
npm run content:answers -- it-de/<unit>
```

Grammar tags are checked against the spine (`grammar-tag-missing`, `grammar-tag-unknown`, `grammar-tag-order`, `grammar-spine-duplicate`, `grammar-spine-order`).

The words of a story are read against the forms written out in `src/content-build/german/`, each waiting for the lesson of
its grammar point: Konjunktiv I (`konjunktiv-1-forms`), the Konjunktiv II that takes its place where it looks like the
indicative (`konjunktiv-haette`, `-koennte`, `-wuerde`, `-strong-forms`) and declined participles (`participle-past-adjective`,
`participle-present-adjective`). The build does not judge whether a sentence of a lesson needs the Konjunktiv, whether the
participle of a verb may stand before a noun (`die geholfene Frau` may not), or whether its ending fits the noun: the
second read does.

Not checked yet: that a tag is recycled by the lessons the syllabus names, and cross-checks against an open lexicon.

## 6. Size

An `en-it` unit of two lessons is about 8 KB; an `it-de` A2 unit of 5 lessons and 59 items is about 54 KB and a B1
unit of 5 lessons and 75 items about 75 to 90 KB; a B2 unit is expected near 95 KB. A unit may take 110,000 bytes of minified JSON (`UNIT_MAX_BYTES`
in `src/content-build/build.ts`); a unit is never split to fit, so shorten explanations before anything else and
leave about 1,500 bytes free for the `review` record and the second read. Keep the catalog (a few dozen bytes per
unit, listed with its hash) far under 100 KB. Never inline audio or images in a unit.

## 7. Quality rules

- No private or site data in any sentence; generic names (Anna, Marco), neutral situations, no brands.
- Neutral, respectful, factual tone; no politics or religion as a subject.
- Levels progress; each lesson has one grammar point; no duplicated exercises or reused sentences.
- **Every exercise has one unambiguous correct answer, or an explicit `answers` list.**
- Do not claim audio, speech scoring or images exist.

## 8. Done checklist

- [ ] `index.json` lists the unit; ids locked with `npm run content:lock`.
- [ ] `npm run validate:content` has 0 errors; `npm test` green.
- [ ] Correctness pass done; `review` recorded.
- [ ] Placement updated when a level was added; id map when ids moved.
- [ ] `version` bumped; CHANGELOG line added; committed with explicit paths, nothing pushed unless asked.
