# Changelog

## [Unreleased]

### Added

- The app icon is now part of the Dominevo app family, and the screens sit in the viewer shell: the bottom bar no longer covers content, and a lesson, test or review hides it and returns to the list on Back (planning#1396)
- First version: a native app in the viewer for learning a language. Four tabs (Learn, Review, Downloads, More) and a Settings entry for the daily reminder, in English and Italian (planning#1396)
- Lessons per language pair and level, written ahead of time and served by the hub as an index and one file per unit. Each level is downloaded to the phone, shows its size before the download and works offline. This version ships English to Italian, A1 and A2, two units each (planning#1396)
- Exercises: choose, fill in, translate (forgiving of case, accents and punctuation), put the words in order, listening (hear and pick), dictation, gender (the article of a noun) and pronunciation. Idiom exercises, matching and reading are in the content format and the app skips them until it has a screen for them. Listening shows no sentence and pronunciation is self-assessed, because the viewer has no audio or speech module yet
- A placement test and levels A1 to C2: the level moves up when every lesson of the current level is done at 70% or more
- Spaced repetition (FSRS) for the words of finished lessons, rated Again, Hard, Good or Easy
- Progress is kept on the phone first and on the hub per person, merged when the phone reconnects (best score per lesson, latest review per word, better streak)
- A daily reminder at a time and on the days you pick, skipped on a day you already practised, sent as a hub notification event (`language-practice/reminder`), once per learner per day across all pairs and in the app's language; extra lessons are limited to 5 an hour
- An optional extra lesson written by the hub's language model, off with its reason when the hub has none

### Changed

- Content format 2: every lesson names what you can do after it, has an introduction with examples and an explanation on every exercise; words carry what the language needs (the article and plural of a noun, the auxiliary and participle of a verb from A2); the English to Italian lessons were rewritten in it and have ten or more exercises each. Your progress on the old lessons and words is moved to the new ids the first time it is read (planning#1396)

- Progress sync no longer stops as your word list grows: the phone sends small changes instead of the whole record, they survive being offline and a retry never counts twice, two phones end up with the same progress, the streak counts the days of all your devices, the reminder follows your time zone through daylight-saving changes, and a record that cannot be fully read is kept and repaired instead of being overwritten (planning#1396)
- Progress is more careful on the way up and across devices: a lesson is finished by its exercises (half on one phone and half on another counts as finished, a repeat never undoes it, and a lesson where you skipped everything counts as done, with no score, so it never keeps a unit or level locked; the best score of a lesson is the best over every run on every device, and the old progress keys are removed only after the new state is saved), a hub or phone holding data from a newer app is never overwritten (the app asks you to update), your queued changes and progress are saved together so a crash cannot lose them, settings from before the update are kept, a phone with a wrong clock cannot push dates into the future, and an old settings change cannot undo a newer one. In writing, a German noun without its capital is right with a note, and an Italian word with a different ending (mangiamo / mangiano) is wrong, and an exercise can mark an accent or a spelling (e / è, Masse / Maße) as the point so it is graded wrong (planning#1396)
- Answers are checked per language: German accepts ae, oe, ue and ss for ä, ö, ü and ß but not a missing umlaut, Italian forgives a missing accent with a note, and a single typo in a longer word is "almost" and shown with the right answer. Wrong exercises come back before the lesson ends, choices are shuffled, a lesson left half-way resumes, listening no longer shows the sentence, pronunciation is no longer scored, and only the words of exercises you actually did join the review. Speaking and listening can be skipped for the session without affecting the score (planning#1396)
