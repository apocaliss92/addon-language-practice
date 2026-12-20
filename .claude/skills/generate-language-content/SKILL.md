---
name: generate-language-content
description: Use when generating or extending language-practice content - a new lesson module for a language pair and CEFR level, new lessons or units in an existing module, or the placement test. Covers the schema, the target matrix, the procedure, validation and the correctness pass.
---

# Generating language-practice content

Content is made **offline, ahead of time**, and is fixed for the user: it is committed JSON under
`content/`, never edited on a node. (The optional "extra lesson" in the app is a different thing: the hub's
LLM at runtime, `src/hub/extra-lesson.ts`. Do not touch it for this work.) Spec: planning#1396.

## 1. Where content lives

| Path | What |
| --- | --- |
| `content/modules/<from>-<to>-<level>.json` | One module per language pair and level, e.g. `en-it-a1.json` (lower-case level). |
| `content/placement/<from>-<to>.json` | One placement test per pair (levels A1..C2, 4 items per level today). |
| `src/shared/content-schema.ts` | **The schema (source of truth).** Read it before writing; do not copy it elsewhere. |
| `src/content-build/build-catalog.ts` | Validation, catalog, sizes, `matrixGaps` (cells a level still lacks). |
| `src/content-build/generation-hook.ts` | The `ContentGenerator` contract (`GenerationRequest`: from, to, level, cells). Calls no model: you are the generator; the output must pass the same checks. |
| `src/shared/answer-check.ts` | How typed answers are graded (see section 5). |
| `scripts/build-content.ts` | The validator and builder. |

`from` is the language the learner KNOWS (prompts, titles, `grammar`, `meaning` are written in it); `to` is the
language taught (`term`, `example`, `answers`, `spoken`, `phrase` are in it). `en-it` = "I speak English, I
learn Italian". `from` and `to` must differ. The module `id` must equal `<from>-<to>-<level lower-case>`
(enforced).

## 2. Schema, in brief (details and constraints: `content-schema.ts`)

- Module: `schemaVersion: 1`, `id`, `from`, `to` (`it|en|de`), `level` (`A1..C2`), `title`, `version`
  (`x.y.z`), `source` (`authored` | `generated`), `units[]` (>= 1).
- Unit: `id`, `title`, `lessons[]` (>= 1). Lesson: `id`, `title`, `skill` (`reading|listening|writing|speaking`),
  `topic` (`personal|public|work|education`), `grammar` (one grammar point, in `from`), `words[]`, `exercises[]` (>= 1).
- Word: `id`, `term`, `meaning`, optional `example`. Words feed spaced repetition (FSRS) after the lesson.
- Every id matches `^[a-z0-9][a-z0-9-]*$`. **Exercise ids are unique across the whole module** (enforced);
  word ids are not enforced but keep them unique too (`a1-ciao`).
- Every text is trimmed and non-empty. Put the file's `source` as `generated` for LLM output, `authored` for hand-written.

## 3. Target matrix and what exists

Target (operator decision 2026-12-20): `it`, `en`, `de` in any direction (6 ordered pairs: en-it, de-it,
it-en, de-en, it-de, en-de) x CEFR A1..C2 = **36 modules**, plus **6 placement tests**. Each lesson names a
cell of level x skill x topic x grammar; the build reports `skill x topic` coverage per level out of 16
(4 skills x 4 topics). Target per module: all 16 cells filled, units grouped by theme, lessons increasing in
difficulty.

Exists today: `en-it-a1` and `en-it-a2` only (2 units, 3 lessons, 12 words each, 3 of 16 cells covered) and
`placement/en-it` (A1 and A2, 4 items each). **Everything else is missing.** The app UI exists in en and it
only (`i18n/`, `src/rn-app/i18n/`); a `de` UI is a separate task, not content.

## 4. Procedure

1. **Pick the target** (pair + level) and read the existing module of the neighbouring level, so you continue
   rather than restart. Run `npm run validate:content` to see current coverage.
2. **Syllabus first, in a scratch note (not committed):** list the 16 cells (skill x topic), the grammar point
   of each lesson and the 8-15 words it introduces. Use the CEFR Companion Volume descriptors and the
   per-language profiles (English Vocabulary/Grammar Profile, Profilo della lingua italiana, Profile Deutsch)
   and exam word lists only to decide WHAT to cover. **Never copy their text.** Only CC-licensed data
   (e.g. Tatoeba sentences, CC-BY) may be reused, with attribution; say so in the CHANGELOG line.
3. **Write the module** at `content/modules/<id>.json`: unit by unit, 3-6 lessons per unit, 5-8 exercises per
   lesson with a rotation of types (section 5). Draw a pool larger than needed, then drop near-duplicates.
4. **Validate:** `npm run validate:content` (= `tsx scripts/build-content.ts --check`). It must print no issue
   lines, one report line per module, and `<level>: N/16 skill x topic cells covered`. Any issue is printed as
   `file: path: message` and exits 1. Then `npm test` (vitest, ~130 tests; no server needed).
5. **Correctness pass** (a second read, ideally a different model or a fresh context, with the schema and this
   file as the only input). For EVERY exercise check:
   - the target-language sentence is grammatical and natural; accents, articles, gender, case, word order right;
   - the answer is the only correct one for a `choice`/`fill`, or `answers` lists every acceptable variant for
     `translate`/`listening` (contractions, formal/informal, optional subject pronouns);
   - the vocabulary and the grammar fit the level (a B1 lesson does not use A1 only; an A1 lesson has no subjunctive);
   - the `from`-language prompt and `meaning` are accurate and not a calque that gives the answer away.
   Fix, re-run step 4, record what the pass found in the commit body.
6. **Level progression and duplicates:** the lessons of a module are ordered easy to hard; a word or sentence
   used as an exercise in one lesson is not reused in another; a new level adds, it does not re-teach the
   previous level's items (reuse only as review words, never as copied exercises). Search the neighbouring
   module for the same term before adding it.
7. **Placement test:** when a pair gains a level, add items for that level to `content/placement/<from>-<to>.json`
   (`items[]` of `{ level, exercise }`, 4 per level, easy to hard inside the level; level passes at 70%,
   `src/shared/placement.ts`). A placement item is one exercise from section 5 with a unique id.
8. **Version and changelog:** new module starts at `1.0.0`; a change to an existing module bumps `version`
   (patch = fixes, minor = new lessons/units, major = restructure; the app offers an update when it rises).
   Add a line under `## [Unreleased]` / `### Added` in `CHANGELOG.md`, English, one line, for the operator, e.g.
   "Italian A2 for German speakers: 4 units, 18 lessons (planning#1396)". Never put site or private data in it.
9. **Build once:** `npm run build:content` (writes `dist/content`), `git diff --stat`, then commit explicit paths
   (`content/...`, `CHANGELOG.md`), conventional message `feat(content): <pair> <level> ...`.

## 5. Exercise types and how to author each

All are validated by `ExerciseSchema`. Typed answers are compared leniently (`answer-check.ts`): case, accents,
punctuation and repeated spaces are ignored; words and word order are graded. So write answers plainly and do
not add a variant that differs only by case/accent/punctuation.

| type | Fields | Authoring rules |
| --- | --- | --- |
| `choice` | `prompt`, `options` (2-6, no duplicates), `answer` (index) | Exactly one right option; distractors are plausible but clearly wrong; vary the correct index. |
| `fill` | `prompt` with one `___`, `answers[]` | Prompt in the target language, one blank, one natural word; list a second answer only if truly equally correct. |
| `translate` | `prompt` (in `from`), `answers[]` (in `to`) | List every natural translation (formal/informal, with/without pronoun). Keep short at A1. |
| `reorder` | `prompt` (meaning in `from`), `words[]` shuffled, `answer[]` | `words` must be the same multiset as `answer` (enforced). Only one valid order; avoid sentences with movable adverbs. |
| `listening` | `spoken` (target language), `answers[]` (transcriptions) | **Limit: no audio ships and the viewer has no text-to-speech module yet**, so the app SHOWS the sentence. Write it as if it will be spoken (natural, punctuation-light); `answers` hold the plain transcription(s). Do not reference audio files. |
| `pronunciation` | `phrase`, `meaning` | **Limit: self-assessed** ("I said it out loud"); no speech recognition. Choose phrases useful to say, 2-6 words at A1. |

Skills map loosely onto types: reading -> choice/fill, listening -> listening/translate, writing ->
translate/fill/reorder, speaking -> pronunciation/translate. A lesson should mix at least three types.

## 6. Size and limits

- No hard cap in the schema except: `choice` 2-6 options, `reorder`/`placement` as above, `exercises >= 1`,
  `units >= 1`. Keep a module to roughly 40-60 KB (it is downloaded whole on a phone, the Downloads screen
  shows its size); the catalog records `bytes` per module.
- One lesson: 5-8 exercises, 6-12 words. One unit: 3-6 lessons. One module: 4-8 units.
- Hub routes cap request bodies at 512 KB (`src/hub/routes.ts`), which does not limit modules but keeps
  you honest: never inline audio or images in a module.

## 7. Quality rules

- No private or site data (names, addresses, hosts, operator details) in any sentence; use generic names
  (Anna, Marco) and neutral situations.
- Neutral, respectful, factual tone; no politics or religion as a subject of an exercise; no brand names.
- Levels progress (CEFR descriptors); each lesson has one grammar point, stated in `from`.
- No duplicated exercises or reused sentences across lessons or levels.
- **Every exercise has exactly one unambiguous correct answer, or an explicit `answers` list.** If you cannot
  say why a sentence has a single answer, rewrite it.
- Do not claim audio, speech scoring or images exist.

## 8. Done checklist

- [ ] File name and `id` match `<from>-<to>-<level>`; `source` and `version` set.
- [ ] `npm run validate:content` prints no issue; coverage line reported; `npm test` green.
- [ ] Correctness pass done on every exercise (grammar, accepted answers, level fit); findings noted.
- [ ] No duplicated items; no private data; levels progress.
- [ ] Placement test updated when a level was added.
- [ ] `version` bumped for a changed module; CHANGELOG line added.
- [ ] Committed with explicit paths; nothing pushed unless asked.
