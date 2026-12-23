# Language Practice (Dominevo addon)

A native app for the Dominevo viewer shell that teaches a language. The addon ships an `rn-plugin` app
(`app-source` capability) and a small backend on the hub; the phone reads the course (the catalog, a level's index and its unit files) from the hub, online, and keeps
your progress on the phone first.

Package: `@apocaliss92/dominevo-addon-language-practice`. Addon id: `language-practice`. Planning: #1396.

## What it does

- **Learn**: units and lessons of the levels read from the hub, the CEFR level (A1 to C2), the streak, the placement test.
- **Review**: spaced repetition of the words met in lessons (FSRS-5, default weights, 90% retention); free training; the learner's words, idioms and mistakes. Mistakes are grouped by topic (`model/review/errors.ts`): the exercise's own grammar tag, else its lesson's, labelled from the pair's `grammar.json` (fetched from the hub, falling back to the lesson's own written point); article, matching and dictation mistakes are word topics, named by the language profile and the app's strings. A mistake with no topic is listed under «Other mistakes», never dropped. A topic opens with its lesson's rule and trains only itself; a mistake leaves after two right answers in a row.
- **Dictionary** (`src/rn-app/dictionary/`, model in `src/rn-app/model/dictionary/`): search in either language of the pair, the learner picks the typing language; filters for studied words, idioms (the former Idioms section) and false friends. A word page, and a word sheet that opens only from single words inside this app (the word list); never from a word inside a sentence. "Add to review" appears only when the hub returns a `reviewWord`; "Remove from review" is on the full page only, behind a confirm. A false-friend warning is shown on the word page and on a review card after the answer, never before; a doubtful one shows its note. Pack state is said as it is (ready, not installed, unreadable), and a form with no entry says to try the base form. Offline or with the hub unreachable the words on the phone still answer and the screen says the full dictionary needs the hub. Searches are debounced and a late answer never replaces a newer one. Every page that shows pack data carries the source credit and a link to the Sources page (`dictionary/sources`).
- **More**: an optional extra lesson written by the hub's language model; the language when the hub has more than one pair; the sync state.
- **Settings** (added by the kit): the daily reminder, time and days.

A language pair `en-it` is "I speak English, I learn Italian": prompts and explanations are in `from`, the exercises teach `to`.

Generating or extending content: follow `.claude/skills/generate-language-content/SKILL.md`.

## Layout

| Path | What |
| --- | --- |
| `content/<pair>/<level>/index.json`, `<unit>.json`, `idioms.json` | The authored level: the units in order, one file per unit, the idiom deck. |
| `content/<pair>/placement.json`, `ids.lock.json`, `id-map.json` | The placement test, the lock of every id ever published, and (when the ids changed) the map from the old ids to the new. |
| `src/shared/content/` | The content schema (v2), split by concern: `common`, `item`, `exercise`, `lesson`, `catalog`. Discriminated unions: an item by `kind` then `pos`, an exercise by `type`. |
| `src/shared/languages/` | One profile per language: genders and articles, whether plurals are required, which verb fields from which level, the answer normaliser. A new language is a profile and its tests. |
| `src/content-build/` | The validator and the builder: id checks, profile checks, the real answer checker run on every exercise, duplicates, review record. |
| `scripts/validate-content.ts` | `npm run validate:content`: findings (errors fail, warnings print), sizes, coverage. |
| `src/shared/content/read.ts` | How the phone reads content: version first, unknown keys ignored, an unknown exercise kind skipped, an unreadable level reported. The schemas stay strict for the build. |
| `scripts/lock-ids.ts` | `npm run content:lock -- --pair <pair> [--first] [--remove <id>=<reason>] [--rename <old>=<new>]` (named arguments, any order): the only command that writes `ids.lock.json` (`--first` creates it; `--rename` also writes `id-map.json`). |
| `scripts/build-content.ts` | Validates, then writes `dist/content`: the catalog (level, unit, bytes, hash, counts), the index, units, idiom deck and placement per pair. |
| `src/shared/` | Pure logic shared by hub, app and tests: FSRS, answer checking, placement, progress and its merge, the content schema. |
| `src/hub/` | The backend: routes, the per-user progress store, the reminder rule, the extra lesson. |
| `src/rn-app/` | The app. Only host modules are imported (`react`, `react-native`, `@dominevo/viewer-kit`); the pure logic is inlined by the build. |

A lesson is fixed (10 to 14 exercises of at least four types), names what the learner can do afterwards (`canDo`), its topic (personal, public, work, education) and a grammar point; every exercise names its skill, its activity and an explanation. The validator prints how many lessons each topic and how many exercises each skill a level has.

## Backend routes (`/addon/language-practice/backend/...`, hub login required)

`GET catalog`, `GET level/<pair>/<level>` (the index), `GET unit/<pair>/<level>/<unit>`, `GET idioms/<pair>/<level>`, `GET placement/<pair>`, `GET progress?pair=`, `PUT progress`, `POST extra-lesson`. Content is read from `dist/content`; progress is one row per (user, pair) in the addon's own collection `language-practice:progress` (`declareCollection`). The caller is the id the hub puts in the `x-dominevo-user-id` header. Content files are plain bytes with a known `Content-Length`, never base64 on a capability method.

### Dictionary

`GET dictionary/search?pair=&lang=&q=&offset=&limit=`, `GET dictionary/word?pair=&id=`, `GET dictionary/false-friends?pair=`, `GET dictionary/sources`. The shapes are the Zod schemas in `src/shared/dictionary/schema.ts`. Two sources are merged (`src/hub/dictionary/service.ts`): our own reviewed items, read from the built content, and a free dictionary pack built from [WikDict](https://www.wikdict.com) (data from Wiktionary via DBnary, CC BY-SA 4.0). Our item wins over the pack's entry of the same headword and part of speech. The order of a search is below. A word in neither source is not in the dictionary: nothing translates on the fly.

A pack is one SQLite file per direction (`de-it.sqlite`: German headwords, Italian translations), opened read-only with `node:sqlite` and queried by index, about 2 MB of page cache each. The packs are not in this package (they are data under another licence, tens of MB for four directions): build them with `npm run dictionary:build -- --source <folder of the WikDict files> --out <folder> --date <date of the files>`. The hub opens a pack only when its size and SHA-256 are the ones in the folder's `manifest.json`. `npm run dictionary:measure -- --packs <folder>` prints memory, query times and how many of our words the pack has.

**Installing or replacing the packs.** They live in `<addon data folder>/dictionary` (declared in `dataFolders` with policy `never`: they are rebuildable, so they are in no system backup, and after a restore they are installed again). `dictionary.new` and `dictionary.old`, the two names the second way below uses, are declared the same way; a copy under any other name in the addon data folder is archived by every backup while it exists. The checksum is checked once, when the addon starts, and SQLite reads an open file page by page, so a pack must never be overwritten while the addon runs: `cp` over an open pack would mix two files. Do one of these, and nothing else:

1. Stop the addon, replace the whole folder (packs, `manifest.json` and `LICENCE.txt` together, from one build), start the addon.
2. Or copy the new folder beside the old one (`dictionary.new`), rename the old one away and the new one into place (`mv dictionary dictionary.old && mv dictionary.new dictionary`), then restart the addon at once and delete `dictionary.old`. Between the rename and the restart the running addon sees that its files are gone from their place, closes those directions and answers from our own words (`pack: damaged`): it never reads the new files half-way.

The log says what happened at start, per pack: `opened`, `is missing or is not the file its manifest stamps: not opened`, or that the manifest cannot be read. If a pack goes bad while the addon runs (a row that does not read, a file whose size, date or inode changed), that direction is closed with one warning (`dictionary pack de-it.sqlite is closed (...)`) and stays closed until the restart; the file is looked at before every question, so an overwrite is noticed at the very next search. A manifest that lists a direction twice is refused like one that cannot be read. Every reply carries `full` and `pack`: `ready`, `absent` (no pack installed) or `damaged` (installed but refused or closed). Without a pack that answers our own words still do, with `full: false`: an empty list then means the dictionary is not answering, never that the word does not exist.

**What a search answers, in order.** One rule for our own words and for the pack's, so our words stand in the same order with a pack ready, absent or damaged: (1) the headword exactly as typed; (2) the headword but for capitals, or for `ß` typed `ss` (`haus` finds `Haus` before the verb `hausen`, `strasse` finds `Straße`); (3) a form exactly as typed (`fährt` finds `fahren` before `Fahrt`, `Äpfel` finds `Apfel`); (4) a form but for capitals or `ß`; (5) the headword but for accents and umlauts (`schoen` finds `schön`; an umlaut is only guessed in German and only for a word that is the query spelled out, so `Poet` never lists `Pot`); (6) a form but for accents; (7) the words that start with the query as typed, then those that start with it once an umlaut is spelled out (`maedch` lists `Mädchen`). So `fahrt` gives `Fahrt` then `fahren`. Our own words know the forms the content carries: the plural and genitive of a noun, the present forms written in the item (the irregular ones), the preterite and the participle of a verb, the comparative and superlative of an adjective; a regular form (`ich fahre`, `wir fuhren`, a declined adjective) is found only with the pack. The pack's words that merely start with the query always follow every word of ours. Within one place our own words come first, then the pack's by the source's importance. `inflected` in the reply says whether the language has inflected forms in the source: German has, Italian and English have none, so `vado`, `went` and `parenti` find nothing while `andare`, `go` and `parente` are there. With `inflected: false` and no exact hit the app must say "no entry for this form, try the base form", never "no such word".

**What the builder changes in the source** (each rule is counted in the build output, and the summary is in the licence text of the pack): a sense the source marks as no longer in use (`veraltet`, `archaic`, `obsolete`, `arcaico`) goes last with `archaic: true`, a word that has only such senses is shown, marked, and cannot be put in review, and a review card never asks such a sense; a gender is kept for a noun only; an article is an `article`; a one-word translation the dictionary of its own language does not know is left out when the same sense has one it knows (it removes Spanish and English words and misspellings among the Italian ones, and with them some rare correct synonyms: about half of what it removes, on a sample); a word the source lists without an entry takes its part of speech from the file of its language when every entry agrees (its id keeps `x`).

**Errors of the source.** Nobody corrects a translation by hand. A wrong translation, or a vulgar word the source gives no gloss for, goes in `src/dictionary-build/data/reviewed.json` with its reason (`lang`, `word`, and `target` + `translation` for one translation; without them the word is left out as a headword and as a whole word of a longer one, matched as written: `troia` leaves `Troia`, the city, alone), and the next build leaves it out. A line about one translation never takes the headword away: when that translation is the only one the source gives, the line carries the reviewed one in `instead` (`andare`: `gehen`, `go`), and a build that finds a headword emptied by a line without it stops and names the word. The list is short and is not a filter for vulgar language: `fuck` is out, `fucked` is not.

A dictionary word has an id (`wd.de.fahren.k3x9ab2`: language, headword, and a short hash of the entry's own name in the source) that can never be the id of one of our items. Nothing we decide is in it: not our part of speech, and not which other entries a dump holds, so a later dump with more homographs gives the same ids. It moves in two cases: when the source renames or renumbers the entry, and for a word the source lists with translations and no entry (about one in twenty in German, one in eight in English: `sehr`, `ja`, `yes`), whose hash is taken from the language and the headword until a later dump gives it an entry. A word in review under an id that moved keeps its card and the text stored with it; its page is no longer found, and the word can be added again. Put in review, its text for the card is kept with the progress (`src/shared/dictionary/review-words.ts`, stored value `w`, operation `words`) and its card is an ordinary card `<id>:recognise`. The stored term is part of the identity (`isWordInReview`). A word taken out of review leaves a marker `{ removed: true, at }` that outlives a merge; its card stays, hidden, so adding the word again continues its history; at most 400 words in review and 100 markers, and a marker cut by that bound takes its card with it. The hub never takes a date later than its own clock and answers each batch with the words as it holds them, which the phone keeps: between a removal and an addition made on two phones, the one the hub received last wins, whatever the phones' clocks say. The false friends of a pair are our own file (`src/hub/dictionary/data/false-friends.<pair>.json`); an entry with `doubt: true` overlaps in some sense and waits for a native speaker.

## Build, test, deploy

```bash
npm install              # in this repo only
npm test                 # vitest, no server needed
npm run build            # typecheck, vite (addon), build:content, build:app (the two rn bundles)
dominevo deploy .        # to the dev hub, after a build; the addon runs from its deployed copy
```

`vite build` empties `dist/`, so the order is fixed: addon, then content, then the app.

## The phone's voice and ears

Listening, dictation and pronunciation use the phone's own voice and speech recognition through the kit's `useSpeechOutput` and `useSpeechInput` (host API 23 and a native release; the app still declares host API 22 and checks that the hooks exist, so an older viewer shows no listening or speaking and the lessons are still complete). Nothing goes through the hub or the browser. The language is the BCP 47 tag of the course's profile (`speechTag` in `src/shared/languages`). What the phone can do is asked per language, not known at first (`src/rn-app/voice.tsx`, `model/voice/`): a screen that depends on it waits for the first answer, a lesson keeps what it was opened with, a lesson finished without the listening exercises stays finished (`LessonRecord.size`), and a skipped listening or speaking holds only for the lesson or review in progress. The microphone permission is asked only when the learner taps the microphone. A recognition belongs to the exercise that started it (`model/voice/listen-guard.ts`): leaving the exercise cancels the microphone and a late result is dropped. A pronunciation counts as complete only when every word was understood and nothing was added: a negation the sentence lacks (`negations` in the language profile) or clearly more words goes to retry-or-accept, never to wrong. The calls on the phone's voice are one stable object per provider (`model/voice/engine.ts`) and do nothing after it unmounts.

Still open: a dialogue exercise with a speaker button per line (the content has no such type), undoing a skip within the same lesson, and an "I have finished" button (the phone ends the listening by itself or the learner cancels).

## Known gaps (need work outside this repo)

| Gap | Today | Needs |
| --- | --- | --- |
| Offline course | The course is read online and cached in memory by file hash; no download entry is shown. Progress (a head, 32 card shards, 32 lesson shards and the queue) lives in key-value storage, at most 256 KB per value and about 1 MB for the whole app, measured by a spec at the plan's full size. `src/rn-app/model/file-store.ts` is the interface a download would use. | A file store in the viewer kit (device files, not the key-value store). |
| Reminder delivery | The addon emits `language-practice/reminder` (payload `userId`, `dueCount`, `title`, `body`) once per learner per local day across all language pairs, with `title` and `body` in the app language the learner had when saving the reminder (English or Italian; English otherwise). The last-reminded day lives in its own collection (`language-practice:reminded`), so sending never rewrites progress. Extra lessons are limited to 5 per learner per hour. | A user-targeted notification target in the notification center (`packages/addon-notifications` or its rule cap), so a rule can send that event to the learner named in `userId`. |
| Removing a user | `ProgressStore.deleteUser(userId)` exists and is tested; nothing calls it. | A user-removal hook for addons in `packages/types` (the way `device-removal-hook` works for devices). |
| Extra lesson availability | The screen learns "no model" from the first refused call. | A cheap "is a model reachable" probe on `ctx.api.llm`. |

## Not covered by a test

`LanguagePracticeAddon.onInitialize` (it needs a hub: `ctx.api.settingsStore`, `ctx.dataPlane`, `ctx.eventBus`). Its parts are tested on their own: the routes on a real HTTP listener, the store against an in-memory door, the reminder tick, the app declaration. Verify it on the dev hub after the first deploy.
