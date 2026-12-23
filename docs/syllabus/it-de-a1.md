# Syllabus: German A1 for Italian speakers (it-de), planning#1396 P4

Design only: no lesson is written here and no repository was changed. German terms and Italian titles are as they will appear in the app. The tables are generated from one data file and checked by script (section 7).

## 1. Shape

**12 units, 63 lessons, 717 items**: the pilot unit (5 lessons, 40 items, unchanged) plus 11 new units with 58 lessons and 677 new items (340 nouns, 105 verbs, 81 adjectives, 29 phrases, 122 others). At 12 exercises a lesson, as in the pilot, that is about 756 exercises.

Why this size:
- One grammar point a lesson. A1 needs 59 points; four lessons (`was-traegst-du`, `welche-farbe`, `mein-kopf-tut-weh`, `einen-termin-machen`) return to an earlier point with a new field of words. That gives 63 lessons.
- 5 or 6 lessons a unit. The pilot is 38.7 KB as built for 5 lessons of 8 items on average. With 12 items a lesson is about 8.5 KB, so 6 lessons are about 51 KB and 7 would be about 60 KB, too close to the 64 kB limit: 6 is the maximum.
- 11.7 new items a lesson on average, 12 at most. This is denser than the pilot (8) and close to the ceiling, because of the 5,000-word goal: with 12 to 14 exercises, several exercises must practise two or three items. If batch 1 feels heavy, cut words from the word-field lessons (animals, colours, clothes, compounds) first; no grammar point depends on them.

Proposed split of the 350 lessons (only A1 is designed here):

| Level | Lessons | Items | Idioms |
| --- | --- | --- | --- |
| A1 | 63 | 717 | 30 |
| A2 | 70 | 880 | 90 |
| B1 | 75 | 1,100 | 140 |
| B2 | 75 | 1,200 | 170 |
| C1 | 67 | 1,103 | 170 |
| Total | 350 | 5,000 | 600 |

**The totals do not fit the lesson rule.** 5,000 words in 350 lessons is 14.3 a lesson and the rule allows 12, so 4,200 at most. After this A1 the other 287 lessons would need 14.9 each. Likewise 350 lessons at the pilot's 12 to 13 exercises give about 4,300, not 3,500 (3,500 means 10 a lesson, the minimum). See section 6.

**Idioms.** The A1 deck starts in unit 3 (`meine-sachen`), 3 idioms a unit for 10 units, 30 in all. Units 1 and 2 have none: the learner has no verb forms to read them with. Candidates, all to be checked for register in the correctness pass:

| Unit | Idioms |
| --- | --- |
| meine-sachen | Das ist ein Kinderspiel.; jemandem die Daumen drücken; keine Ahnung haben |
| meine-familie | ganz der Vater sein; wie Hund und Katze sein; das schwarze Schaf sein |
| essen-und-trinken | Das ist mir Wurst.; Das ist nicht mein Bier.; Alles in Butter. |
| mein-tag | mit dem falschen Fuß aufstehen; Morgenstund hat Gold im Mund.; blaumachen |
| freizeit | Übung macht den Meister.; die erste Geige spielen; ins Wasser fallen |
| zu-hause | Tür an Tür wohnen; nicht alle Tassen im Schrank haben; das Geld zum Fenster hinauswerfen |
| unterwegs | nur Bahnhof verstehen; Der Zug ist abgefahren.; auf dem Holzweg sein |
| einkaufen | Das ist Jacke wie Hose.; eine Fahrt ins Blaue; alles durch die rosarote Brille sehen |
| gesundheit | die Nase voll haben; Hals über Kopf; auf großem Fuß leben |
| feste-und-reisen | Es regnet in Strömen.; Das ist Schnee von gestern.; aus allen Wolken fallen |

**Reading.** No reading exercise is planned in A1. One place fits: the last lesson of each unit from `meine-sachen` on, a passage of 30 to 60 words using only words already met, added on top of 10 other exercises. (The current code does have a reading body in the lesson player, `src/rn-app/player/ReadingBody.tsx`, and the pilot has one reading exercise; the daily Review leaves reading out below A2, `READING_FROM` in `today/plan.ts`. The skill file still says there is no screen. See section 6.)

## 2. The grammar spine

Each tag is introduced once, in the lesson named. "Recycled in" is computed from the lesson tables: those lessons must use the point in at least two exercises. "DiB" is the chapter of Deutsch im Blick whose contents page lists the point; "by topic" means the chapter has the topic and the point is our choice.

| # | Tag | Label for the learner | Covers | Introduced in | Depends on | Recycled in | DiB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `noun-capitals` | I nomi con la maiuscola | Greetings; nouns are capitalised | hallo-sagen | none | zahlen-bis-zwoelf, ein-formular, was-ist-das | 1 |
| 2 | `verb-second` | Il verbo al secondo posto | Subject expressed, verb second; ich/du endings | ich-heisse | none | lernst-du-deutsch, im-cafe, ich-esse-gern-suppe, ich-stehe-auf, zuerst-und-danach | 1-2 |
| 3 | `sein-present` | sein al presente | ich bin, du bist, er ist ... | wie-geht-es | verb-second | wie-alt-bist-du, was-machst-du, wir-und-ihr, wie-ist-sie, ich-war-am-meer, ich-bin-gefahren | 1 |
| 4 | `du-sie-register` | du e Sie | Informal and formal address | du-oder-sie | sein-present | was-machst-du, wir-und-ihr, sein-und-ihr, im-cafe, darf-ich, nach-dem-weg-fragen, das-gefaellt-mir | 1 |
| 5 | `w-questions` | Domande con wo, woher, wie, was | Question word first, verb second | woher-wo | verb-second | wie-alt-bist-du, lernst-du-deutsch, was-ist-das, annas-bruder, am-montag, im-wohnzimmer, welcher-bus | 1 |
| 6 | `cardinal-numbers` | I numeri | 1 to 12 | zahlen-bis-zwoelf | none | wie-alt-bist-du, ein-formular, zwei-hunde, ein-kilo-aepfel, wie-spaet-ist-es, der-dritte-mai | 1 |
| 7 | `numbers-units-first` | einundzwanzig: prima le unità | 13 to 100; age with sein | wie-alt-bist-du | cardinal-numbers, sein-present | wie-spaet-ist-es | 1 |
| 8 | `yes-no-questions` | Domande sì/no | Verb first | lernst-du-deutsch | verb-second | was-machst-du, wir-und-ihr, was-ist-das, ich-habe-hunger, was-isst-du, ich-kann-schwimmen | 1 |
| 9 | `profession-no-article` | Professione senza articolo | Ich bin Lehrer; the -in feminine | was-machst-du | sein-present | im-buero | 1, 8 |
| 10 | `present-endings` | Il presente, tutte le persone | -e -st -t -en -t -en; arbeitest | wir-und-ihr | verb-second | ich-habe-hunger, unsere-tiere, was-isst-du, ich-stehe-auf | 1 |
| 11 | `alphabet-spelling` | Lettere, ä ö ü ß | Spelling a name aloud | ein-formular | none | ein-stift-eine-tasche | 1 (first) |
| 12 | `definite-article-gender` | der, die, das | Three genders; er/sie/es for things | was-ist-das | noun-capitals | ein-stift-eine-tasche, nicht-und-kein, zwei-hunde, sein-und-ihr, ich-trinke-einen-tee, im-wohnzimmer, wo-ist-die-katze, der-schreibtisch, welcher-bus | 1 |
| 13 | `indefinite-article` | ein, eine | Nominative | ein-stift-eine-tasche | definite-article-gender | ich-habe-hunger, nicht-und-kein, mutter-und-vater, ich-trinke-einen-tee | 1 |
| 14 | `haben-present` | haben al presente | hast, hat; Hunger/Zeit haben | ich-habe-hunger | present-endings | nicht-und-kein, mutter-und-vater, ich-trinke-einen-tee, seit-gestern-krank, ich-war-am-meer, ich-habe-gepackt | 1 |
| 15 | `negation-nicht-kein` | nicht e kein | kein for a noun with ein or no article; place of nicht | nicht-und-kein | indefinite-article, haben-present | zwei-hunde, wie-ist-sie, ich-trinke-einen-tee, ich-esse-gern-suppe, ich-kann-schwimmen, ich-muss-lernen, darf-ich, meine-wohnung | 1-2 (not a listed point) |
| 16 | `noun-plurals` | Il plurale | die for all; -e, -er, -n, -s, umlaut | zwei-hunde | definite-article-gender | mutter-und-vater, unsere-tiere, ein-kilo-aepfel, der-schreibtisch, mein-kopf-tut-weh, seit-gestern-krank | 1 |
| 17 | `possessive-mein-dein` | mein, dein | Endings like ein | mutter-und-vater | indefinite-article | sein-und-ihr, unsere-tiere, ein-geschenk, mein-kopf-tut-weh | 5 |
| 18 | `possessive-sein-ihr` | sein, ihr, Ihr | Chosen by the owner | sein-und-ihr | possessive-mein-dein | wie-ist-sie, annas-bruder, ein-geschenk | 5 |
| 19 | `adjective-after-sein` | Aggettivo dopo sein | No ending | wie-ist-sie | sein-present | annas-bruder, meine-wohnung, ich-finde-ihn-schoen, welche-farbe (main), wie-ist-das-wetter | 8 (adjectives overview) |
| 20 | `name-genitive-s` | Annas Bruder | -s on a name, no apostrophe | annas-bruder | possessive-mein-dein | welche-farbe | not listed |
| 21 | `possessive-unser-euer` | unser, euer | euer loses an e: eure | unsere-tiere | possessive-sein-ihr, noun-plurals | meine-wohnung, ich-war-am-meer | 5 |
| 22 | `accusative-masculine` | den, einen, keinen, meinen | Accusative: only the masculine changes | ich-trinke-einen-tee | definite-article-gender, indefinite-article, negation-nicht-kein, possessive-mein-dein | was-isst-du, im-cafe, ins-kino, meine-wohnung, ich-finde-ihn-schoen, in-die-stadt, welcher-bus, was-traegst-du (main), im-geschaeft | 2 |
| 23 | `stem-change-e-i` | du isst, er liest | e to i / ie in du, er | was-isst-du | present-endings | ich-esse-gern-suppe, ich-stehe-auf, er-schlaeft-lange, kommst-du-mit, das-gefaellt-mir, ein-geschenk, trink-viel-tee | 3 |
| 24 | `moechten-bracket` | ich möchte ... trinken | First infinitive at the end | im-cafe | accusative-masculine | ein-kilo-aepfel, ich-kann-schwimmen | 4 (modals) |
| 25 | `quantity-no-preposition` | ein Kilo Äpfel | No word for "di"; Kilo, Gramm, Euro stay singular after a number | ein-kilo-aepfel | noun-plurals | trink-viel-tee | 3 (by topic) |
| 26 | `gern-lieber` | gern e lieber | Verb + gern | ich-esse-gern-suppe | verb-second | ich-kann-schwimmen, ins-kino | 4 (by topic) |
| 27 | `clock-time` | Che ore sono | halb, Viertel vor/nach | wie-spaet-ist-es | cardinal-numbers | am-montag, am-bahnhof, einen-termin-machen | 2, 4 |
| 28 | `separable-verbs` | Verbi separabili | Prefix at the end | ich-stehe-auf | verb-second | am-montag, zuerst-und-danach, er-schlaeft-lange, ich-muss-lernen, kommst-du-mit, nach-dem-weg-fragen, am-bahnhof, was-traegst-du, im-geschaeft, mein-kopf-tut-weh, trink-viel-tee, einen-termin-machen | 6 (with the perfect) |
| 29 | `time-prepositions` | am, um, von ... bis | Days and hours; von ... bis added in unit 11 | am-montag | clock-time | zuerst-und-danach, einen-termin-machen (main), im-januar, der-dritte-mai | 2, 4 |
| 30 | `inversion-after-time` | Heute lerne ich | Time first, verb second, subject third | zuerst-und-danach | verb-second, time-prepositions | er-schlaeft-lange, ins-kino, im-buero, wie-ist-das-wetter, ich-habe-gepackt | 2 |
| 31 | `stem-change-a-ae` | er schläft, er fährt | a to ä, au to äu | er-schlaeft-lange | stem-change-e-i | kommst-du-mit, mit-dem-bus, was-traegst-du, das-gefaellt-mir | 3 |
| 32 | `modal-koennen` | können | No ending in ich/er; infinitive last | ich-kann-schwimmen | moechten-bracket | ins-kino, ich-muss-lernen, im-geschaeft, einen-termin-machen, ich-habe-gepackt | 4 |
| 33 | `modal-wollen` | wollen | Against möchte | ins-kino | modal-koennen | kommst-du-mit | 4 |
| 34 | `modal-muessen` | müssen | nicht müssen = non è necessario | ich-muss-lernen | modal-koennen, negation-nicht-kein | darf-ich, kommst-du-mit, der-arzt-sagt | 4 |
| 35 | `modal-duerfen` | dürfen | nicht dürfen = divieto | darf-ich | modal-muessen | der-arzt-sagt | 4 |
| 36 | `coordinating-conjunctions` | und, aber, oder, denn | Position zero | kommst-du-mit | verb-second | einen-termin-machen, ich-habe-gepackt | 4 |
| 37 | `es-gibt` | es gibt | + accusative | meine-wohnung | accusative-masculine | im-wohnzimmer | not listed (geben: 6) |
| 38 | `dative-in-location` | in + dativo (wo?) | im, in der | im-wohnzimmer | definite-article-gender | wo-ist-die-katze, mit-dem-bus, in-die-stadt, im-januar, ich-war-am-meer | 6 |
| 39 | `two-way-prepositions-wo` | auf, unter, neben ... (wo?) | Dative of place | wo-ist-die-katze | dative-in-location | der-schreibtisch, in-die-stadt, ich-war-am-meer | 10 |
| 40 | `compound-nouns` | Parole composte | The last word gives the gender | der-schreibtisch | definite-article-gender | ich-finde-ihn-schoen | 7 |
| 41 | `accusative-pronouns` | mich, dich, ihn, uns, euch | Things too: ihn, sie, es | ich-finde-ihn-schoen | accusative-masculine | was-traegst-du, welche-farbe, das-gefaellt-mir | 7 |
| 42 | `dative-prepositions` | mit, zu, aus + dativo | dem, der; zum, zur | mit-dem-bus | dative-in-location | nach-dem-weg-fragen, am-bahnhof, im-buero, seit-gestern-krank | 6 |
| 43 | `two-way-prepositions-wohin` | in + accusativo (wohin?) | ins, in die, in den | in-die-stadt | two-way-prepositions-wo, accusative-masculine | am-bahnhof, ich-bin-gefahren | 10 |
| 44 | `imperative-sie` | Gehen Sie! | Verb first + Sie | nach-dem-weg-fragen | du-sie-register, yes-no-questions | trink-viel-tee | 7 |
| 45 | `nach-zu-in-destinations` | nach, zu, in | Choice by kind of destination | am-bahnhof | dative-prepositions, two-way-prepositions-wohin | im-buero, ich-bin-gefahren | 6, 10 |
| 46 | `question-welcher` | welcher, welche, welches | Endings like der | welcher-bus | accusative-masculine | welche-farbe, im-geschaeft | 4 (interrogatives) |
| 47 | `time-manner-place` | Quando, come, dove | Order of complements | im-buero | inversion-after-time, dative-prepositions | ich-bin-gefahren | 2, 10 |
| 48 | `dative-pronouns` | mir, dir, ihm, Ihnen | gefallen, helfen, passen | das-gefaellt-mir | dative-prepositions, accusative-pronouns | ein-geschenk, mein-kopf-tut-weh (main), einen-termin-machen, der-dritte-mai | 6-7 |
| 49 | `demonstrative-dieser` | dieser, diese, dieses | Endings like welcher | im-geschaeft | question-welcher | ein-geschenk | not listed |
| 50 | `dative-indirect-object` | meiner Mutter, meinem Freund | geben, schenken + dative + accusative | ein-geschenk | dative-pronouns, possessive-sein-ihr, accusative-masculine | der-dritte-mai | 6 |
| 51 | `seit-present` | seit + presente | da (tempo) | seit-gestern-krank | dative-prepositions | der-arzt-sagt | 6 (dative) |
| 52 | `imperative-du-ihr` | Trink! Nimm! Kommt! | No pronoun | trink-viel-tee | imperative-sie, stem-change-e-i | der-arzt-sagt | 7 |
| 53 | `modal-sollen` | sollen | Advice or order of another person | der-arzt-sagt | modal-muessen | einen-termin-machen | 4 |
| 54 | `time-preposition-im` | im Januar, im Sommer | Months and seasons | im-januar | time-prepositions, dative-in-location | der-dritte-mai, wie-ist-das-wetter | 5 |
| 55 | `ordinals-dates` | am dritten Mai | -te, -ste; am -ten | der-dritte-mai | time-preposition-im, cardinal-numbers | ich-war-am-meer | 5 (by topic) |
| 56 | `impersonal-es` | es regnet, es ist kalt | Weather | wie-ist-das-wetter | sein-present | ich-war-am-meer | 6 (by topic) |
| 57 | `preterite-war-hatte` | war, hatte | Before the perfect | ich-war-am-meer | sein-present, haben-present | ich-habe-gepackt | 5 |
| 58 | `perfect-haben` | ich habe gekauft | ge-...-t, common ge-...-en; participle last | ich-habe-gepackt | haben-present, preterite-war-hatte | ich-bin-gefahren | 5 |
| 59 | `perfect-sein` | ich bin gefahren | Movement and change; no agreement | ich-bin-gefahren | perfect-haben, sein-present | A2 (last lesson of A1) | 5 |

Points that come back in only one later A1 lesson, so A2 must open with them: `numbers-units-first`, `profession-no-article`, `alphabet-spelling`, `name-genitive-s`, `quantity-no-preposition`, `modal-wollen`, `modal-duerfen`, `es-gibt`, `compound-nouns`, `imperative-sie`, `time-manner-place`, `demonstrative-dieser`, `dative-indirect-object`, `seit-present`, `imperative-du-ihr`, `modal-sollen`, `ordinals-dates`, `impersonal-es`, `preterite-war-hatte`, `perfect-haben`.

### Sounds

A second, lighter strand: one pronunciation focus, at most one exercise, in the lesson named. It is not the lesson's grammar point. The pilot already mentions ü, ch, ß and w; these lessons teach them properly or add to them.

| Tag | Focus for an Italian ear | Lesson |
| --- | --- | --- |
| `sound-z` | z is always ts: zwei, zehn, zwölf | zahlen-bis-zwoelf |
| `sound-ei-ie` | ei = "ai", ie = long i: dreizehn, siebzehn | wie-alt-bist-du |
| `sound-alphabet` | names of the letters; ä ö ü ß; v = f, w = v, j = i | ein-formular |
| `sound-sp-st` | sp, st at the start = "schp", "scht": Stift, Straße | ein-stift-eine-tasche |
| `sound-h` | h is breathed: haben, Hunger, heute; silent after a vowel (Uhr) | ich-habe-hunger |
| `sound-ch-ich` | soft ch after e, i, ä, ö, ü: nicht, richtig, leicht | nicht-und-kein |
| `sound-umlaut` | ä ö ü in plurals: Männer, Häuser (äu = "oi"), Wörter | zwei-hunde |
| `sound-ch-ach` | hard ch after a, o, u: Tochter, Buch | mutter-und-vater |
| `sound-final-er` | -er at the end is almost an a: Vater, Mutter, Bruder | sein-und-ihr |
| `sound-oe` | ö: schön against schon | wie-ist-sie |
| `sound-pf` | pf: Apfel | ich-trinke-einen-tee |
| `sound-long-short` | long and short vowels: lesen / essen, nehmen / nimmst | was-isst-du |
| `sound-separable-stress` | the stress is on the separable prefix: AUFstehen | ich-stehe-auf |
| `sound-ae` | ä: schläft, fährt | er-schlaeft-lange |
| `sound-ue` | ü: müssen, Prüfung, spülen (against Mutter, musst) | ich-muss-lernen |
| `sound-compound-stress` | the first part of a compound carries the stress: SCHREIBtisch | der-schreibtisch |
| `sound-r` | r in the throat at the start of a syllable: Rücken, frisch; vowel-like at the end: mehr | trink-viel-tee |

### Against the order of Deutsch im Blick

Read from the public contents pages of the ten chapters (coerll.utexas.edu/dib/toc.php); order only, no text used. The book is made for students in a classroom with a separate grammar site; ours has one point a lesson.

Kept: greetings, origin, numbers, sein/haben, gender and plural first (chapter 1); clock, days and the accusative next (2); e/i and a/ä verbs with food and the day (3); modals with free time (4); possessives with the family, war/hatte before the perfect (5); the dative with travel (6); imperative with health (7).

Changed, and why:

| Point | Book | Here | Reason for Italian speakers |
| --- | --- | --- | --- |
| Alphabet | first thing | end of unit 2 | Spelling a name needs numbers and a form to be useful; a letter list as lesson one is dull. |
| Articles | all in chapter 1 | der/die/das, then ein, then kein, one lesson each | Three genders against two, and no link to the Italian gender: the largest source of errors. |
| nicht / kein | not listed as a point | unit 3 | Italian has one "non"; without `kein` a learner cannot answer "Hast du Zeit?". |
| Possessives | chapter 5 | unit 4, before the accusative | They need only the nominative, and prepare the endings of the accusative. sein/ihr gets its own lesson (suo/sua follows the thing, German the owner). |
| Accusative | chapter 2 | unit 5, with food | The learner first needs the genders firm; only the masculine changes. |
| Separable verbs | chapter 6, with the perfect | unit 6, in the present | A daily routine cannot be told without aufstehen, einkaufen, anrufen; the split is new to Italians. |
| Verb second after a time word | chapter 2, with weil | unit 6, alone | "Domani io vado" keeps its order in Italian; weil is A2. |
| Perfect | chapter 5 | last two lessons | It needs the sentence bracket, learned first on modals and separable verbs. Close to Italian passato prossimo, so two lessons are enough. |
| Dative | chapter 6 | unit 8 as a place (im, in der), unit 9 after mit/zu, unit 10 as a person | Three uses in three steps; Italian has no case endings. |
| Two-way prepositions | chapter 10 | unit 8 (wo?), unit 9 (wohin?) | "In" does both jobs in Italian, so the two halves are taught apart, then contrasted. |
| Left for A2 or later | 6 to 10 | not in A1 | Perfect of separable and inseparable verbs, reflexives, comparatives, weil / dass, infinitive with zu, adjective endings, Konjunktiv II, preterite. |

## 3. Units and lessons

How to read the tables. Nouns: article, singular (plural). `auf·stehen` marks a separable prefix; the stored term is `aufstehen`. An id is the slug of the term (ä = ae, ß = ss) and is written only when it carries a sense. Phrases are in italics; their id is the slug of the phrase. `=` gives the Italian sense when a word has more than one. `[?]` is a form to confirm (section 5.1). **N** introduces the point, **R** returns to it. Types: C choice, F fill, T translate, R reorder, L listening, D dictation, P pronunciation, G gender, M match. Match is always extra to the 4 types counted. Every lesson also has one intro with 2 to 4 examples of at most 9 words.

### Unit 1: `kennenlernen`, Conoscersi (finished, unchanged)

Tags to give its five lessons: `hallo-sagen`: `noun-capitals`; `ich-heisse`: `verb-second`; `wie-geht-es`: `sein-present`; `du-oder-sie`: `du-sie-register`; `woher-wo`: `w-questions`.

### Unit 2: `wer-bist-du`, Chi sei e che cosa fai

6 lessons, 71 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `zahlen-bis-zwoelf` | I numeri da 1 a 12 | So contare da uno a dodici e capire un numero quando lo sento. | personal | N `cardinal-numbers`; `sound-z` | (12) eins; zwei; drei; vier; fünf; sechs; sieben; acht; neun; zehn; elf; zwölf | hallo, danke, bitte | C F T L D P M |
| `wie-alt-bist-du` | Quanti anni hai? | So dire quanti anni ho e chiedere l'età a un amico. | personal | N `numbers-units-first`; `sound-ei-ie` | (12) null; dreizehn; sechzehn; siebzehn; zwanzig; einundzwanzig; dreißig; hundert; alt = vecchio; con i numeri: di ... anni; das Jahr (Jahre); die Zahl (Zahlen); *Wie alt bist du?* | ich, du, sein, und, eins | C F T R L D P |
| `lernst-du-deutsch` | Paesi e lingue | So dire quale lingua imparo e fare una domanda a cui si risponde sì o no. | personal | N `yes-no-questions` | (12) lernen; Italien; Deutschland; Österreich; die Schweiz (no pl.); Deutsch; Italienisch; Englisch; das Land (Länder) = paese, nazione; auch; oder; nur | kommen, aus, wohnen, ja, nein, woher | C F T R L D M |
| `was-machst-du` | Che lavoro fai? | So dire che lavoro faccio e chiederlo a un'altra persona. | work | N `profession-no-article` | (12) was; machen; arbeiten; der Beruf (Berufe); der Lehrer (Lehrer); die Lehrerin (Lehrerinnen); der Arzt (Ärzte); die Ärztin (Ärztinnen); der Student (Studenten); die Studentin (Studentinnen); der Verkäufer (Verkäufer); die Verkäuferin (Verkäuferinnen) | sein, er, sie-she, sie-formal, herr, frau | C F T R L G P |
| `wir-und-ihr` | Noi, voi, loro | So parlare di più persone: noi, voi, loro. | personal | N `present-endings` | (11) wir; ihr = voi; sie = loro `sie-they`; der Freund (Freunde); die Freundin (Freundinnen); Leute (pl. only); leben; studieren = studiare all'università; zusammen; jetzt; der Kurs (Kurse) | lernen, machen, wohnen, kommen, sein | C F T R L D |
| `ein-formular` | Compilare un modulo | So dire e scrivere il mio nome lettera per lettera e compilare un modulo semplice. | public | N `alphabet-spelling`; `sound-alphabet` | (12) der Vorname (Vornamen); der Nachname (Nachnamen); die Adresse (Adressen); die Straße (Straßen); die Hausnummer (Hausnummern); der Wohnort (Wohnorte); die Telefonnummer (Telefonnummern); die E-Mail (E-Mails) [?]; das Formular (Formulare); der Buchstabe (Buchstaben); buchstabieren; schreiben | heissen, wie, null, zwanzig, wie-bitte | C F T L D P G |

### Unit 3: `meine-sachen`, Le cose intorno a me

5 lessons, 57 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `was-ist-das` | Che cos'è? | So chiedere che cos'è un oggetto e dirne il nome con der, die o das. | personal | N `definite-article-gender` | (12) das = questo, ciò; es = esso; soggetto neutro; der Tisch (Tische); der Stuhl (Stühle); die Lampe (Lampen); das Buch (Bücher); die Tür (Türen); das Fenster (Fenster); der Computer (Computer); das Bild (Bilder); *Ich weiß nicht*; *Ich verstehe nicht* | was, sein, er, sie-she, herr, frau | C F T R L G M |
| `ein-stift-eine-tasche` | Un e una | So nominare gli oggetti che ho in borsa usando un e una. | personal | N `indefinite-article`; `sound-sp-st` | (12) ein; der Stift (Stifte); das Heft (Hefte); die Tasche (Taschen); der Schlüssel (Schlüssel); der Rucksack (Rucksäcke); die Brille (Brillen); das Handy (Handys); die Uhr (Uhren) = orologio; con un numero: le ore ...; das Wörterbuch (Wörterbücher); die Flasche (Flaschen); *Wie heißt das auf Deutsch?* | das, eins, tisch, buch, was | C F T R L G D |
| `ich-habe-hunger` | Ho fame, ho tempo | So dire che ho fame, sete, tempo o una domanda. | personal | N `haben-present`; `sound-h` | (11) haben; der Hunger (no pl.); der Durst (no pl.); die Zeit (Zeiten); das Geld (no pl.); die Frage (Fragen); die Idee (Ideen); das Problem (Probleme); das Glück (no pl.); die Angst (Ängste); heute | ein, ich, du, wir, ihr, muede | C F T R L D P |
| `nicht-und-kein` | Non e nessuno | So negare una frase e dire che non ho o non è una cosa. | personal | N `negation-nicht-kein`; `sound-ch-ich` | (11) kein; nicht; aber; neu; groß; klein; kaputt; richtig; falsch; leicht = facile; leggero; schwer = difficile; pesante | haben, zeit, geld, hunger, alt, problem | C F T R L D |
| `zwei-hunde` | Uno, due, tanti | So parlare di più cose e chiedere quante sono. | personal | N `noun-plurals`; `sound-umlaut` | (11) das Kind (Kinder); der Mann (Männer) = uomo; marito; das Haus (Häuser); das Auto (Autos); der Hund (Hunde); die Katze (Katzen); das Foto (Fotos); das Wort (Wörter); der Ball (Bälle); viele; *Wie viele?* | buch, tisch, stuhl, tasche, zwei, drei, kein | C F T R L D P |

### Unit 4: `meine-familie`, La mia famiglia

5 lessons, 56 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `mutter-und-vater` | Mamma, papà e gli altri | So presentare la mia famiglia con mio e tuo. | personal | N `possessive-mein-dein`; `sound-ch-ach` | (11) mein; dein; die Familie (Familien); die Mutter (Mütter); der Vater (Väter); Eltern (pl. only) = genitori; der Bruder (Brüder); die Schwester (Schwestern); Geschwister (pl. only) = fratelli e sorelle; der Sohn (Söhne); die Tochter (Töchter) | das, haben, ein, kind, heissen | C F T R L G M |
| `sein-und-ihr` | Suo di lui, suo di lei | So dire di chi è una cosa o un parente: di lui, di lei o Suo. | personal | N `possessive-sein-ihr`; `sound-final-er` | (12) sein = suo, di lui `sein-possessive`; ihr = suo, di lei; loro `ihr-possessive`; Ihr = Suo, formale `ihr-formal`; der Name (Namen); der Großvater (Großväter); die Großmutter (Großmütter); Großeltern (pl. only); der Onkel (Onkel); die Tante (Tanten); der Cousin (Cousins); die Cousine (Cousinen); der Enkel (Enkel) | mein, dein, bruder, mutter, sie-formal | C F T R L G |
| `wie-ist-sie` | Com'è? | So descrivere una persona con parole semplici. | personal | N `adjective-after-sein`; `sound-oe` | (12) jung; nett; freundlich; lustig; ruhig; schön; hübsch; schlank; dick; intelligent; sportlich; sehr | gross, klein, alt, schwester, nicht | C F T R L D P |
| `annas-bruder` | Il fratello di Anna | So dire di chi è parente una persona e se è sposata o no. | personal | N `name-genitive-s` | (11) wer; verheiratet; ledig; geschieden; allein; der Nachbar (Nachbarn); die Nachbarin (Nachbarinnen); der Junge (Jungen); das Mädchen (Mädchen); das Baby (Babys); der Mensch (Menschen) | mann, frau, bruder, tochter, freund | C F T R L G D |
| `unsere-tiere` | I nostri animali | So parlare dei nostri animali e chiedere dei vostri. | personal | N `possessive-unser-euer` | (10) unser; euer; das Tier (Tiere); der Vogel (Vögel); der Fisch (Fische); das Pferd (Pferde); die Kuh (Kühe); die Maus (Mäuse); süß = dolce; carino; lieben | hund, katze, ihr, wir, name, mein | C F T R L G D |

### Unit 5: `essen-und-trinken`, Mangiare e bere

5 lessons, 60 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ich-trinke-einen-tee` | Bevo un tè | So dire che cosa bevo, compro o mi serve. | personal | N `accusative-masculine`; `sound-pf` | (12) trinken; kaufen; brauchen; der Kaffee (Kaffees); der Tee (Tees); der Saft (Säfte); der Apfel (Äpfel); der Käse (Käse) [?]; das Brot (Brote); das Ei (Eier); das Wasser (no pl.); die Milch (no pl.) | ein, kein, haben, schluessel, durst | C F T R L G D |
| `was-isst-du` | Che cosa mangi? | So dire che cosa mangio e chiedere a un amico che cosa prende. | personal | N `stem-change-e-i`; `sound-long-short` | (12) essen; nehmen; sprechen; lesen; sehen; das Fleisch (no pl.); die Wurst (Würste); das Gemüse (no pl.); das Obst (no pl.); der Salat (Salate); der Reis (no pl.); vegetarisch | apfel, kaese, hunger, deutsch, buch | C F T R L D G |
| `im-cafe` | Al bar | So ordinare al bar in modo gentile e chiedere il conto. | public | N `moechten-bracket` | (12) möchten; das Café (Cafés); der Kuchen (Kuchen); das Eis (no pl.) = gelato; ghiaccio; die Tasse (Tassen); das Glas (Gläser); der Zucker (no pl.); mit; ohne; die Speisekarte (Speisekarten); die Rechnung (Rechnungen); *Zahlen, bitte!* | kaffee, tee, milch, trinken, essen, bitte | C F T R L D P |
| `ein-kilo-aepfel` | Un chilo di mele | So comprare una quantità di cibo e chiedere il prezzo. | public | N `quantity-no-preposition` | (12) das Kilo (Kilos) [?]; das Gramm (Gramme) [?]; die Packung (Packungen); die Dose (Dosen); die Kartoffel (Kartoffeln); die Tomate (Tomaten); der Euro (Euros) [?]; der Cent (Cents) [?]; kosten; billig; teuer; *Was kostet das?* | apfel, flasche, wasser, moechten, hundert | C F T R L D M |
| `ich-esse-gern-suppe` | Che cosa ti piace mangiare? | So dire che cosa mangio o faccio volentieri e che cosa preferisco. | personal | N `gern-lieber` | (12) gern; lieber; kochen; schmecken; lecker; das Frühstück (Frühstücke); das Mittagessen (Mittagessen); das Abendessen (Abendessen); die Suppe (Suppen); die Nudel (Nudeln); die Pizza (Pizzas) [?]; *Guten Appetit!* | essen, trinken, lesen, fleisch, gemuese, auch | C F T R L D |

### Unit 6: `mein-tag`, La mia giornata

5 lessons, 57 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `wie-spaet-ist-es` | Che ore sono? | So chiedere e dire che ore sono. | public | N `clock-time` | (12) *Wie spät ist es?*; halb = mezz'ora prima dell'ora nominata; das Viertel (Viertel) = quarto; vor = prima di; davanti a; nach = dopo; con le ore: e; die Minute (Minuten); die Stunde (Stunden); die Sekunde (Sekunden); spät; früh; kurz; pünktlich | uhr, zwoelf, zwanzig, es, sein | C F T L D P M |
| `ich-stehe-auf` | Mi alzo presto | So raccontare che cosa faccio in casa e fuori durante il giorno. | personal | N `separable-verbs`; `sound-separable-stress` | (10) auf·stehen; auf·wachen; auf·hören; auf·räumen; an·rufen; ein·kaufen; fern·sehen; aus·gehen; dann; immer | frueh, spaet, kochen, heute, freund | C F T R L D P |
| `am-montag` | Da lunedì a domenica | So dire in che giorno e a che ora faccio una cosa. | personal | N `time-prepositions` | (12) der Montag (Montage); der Dienstag (Dienstage); der Mittwoch (Mittwoche); der Donnerstag (Donnerstage); der Freitag (Freitage); der Samstag (Samstage); der Sonntag (Sonntage); die Woche (Wochen); das Wochenende (Wochenenden); am; um; wann | arbeiten, einkaufen, kurs, uhr | C F T R L D M |
| `zuerst-und-danach` | Prima, dopo, domani | So raccontare la giornata in ordine, dalla mattina alla notte. | personal | N `inversion-after-time` | (11) der Morgen (Morgen) = mattina; der Vormittag (Vormittage); der Mittag (Mittage); der Nachmittag (Nachmittage); der Abend (Abende); die Nacht (Nächte); der Tag (Tage); morgen = domani `morgen-tomorrow`; übermorgen; zuerst; danach | dann, aufstehen, am, fernsehen, heute | C F T R L D |
| `er-schlaeft-lange` | Dormire, andare, cominciare | So dire quando dormo, quando vado al lavoro e con che frequenza. | personal | N `stem-change-a-ae`; `sound-ae` | (12) schlafen; fahren = andare con un mezzo; gehen = andare a piedi; laufen; waschen; an·fangen; die Arbeit (Arbeiten); das Büro (Büros); das Bett (Betten); oft; manchmal; nie | immer, morgen, nacht, auto, um | C F T R L G D |

### Unit 7: `freizeit`, Tempo libero

5 lessons, 59 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `ich-kann-schwimmen` | So nuotare | So dire che cosa so fare e chiederlo a un amico. | personal | N `modal-koennen` | (11) können; schwimmen; tanzen; singen; spielen; wandern; das Klavier (Klaviere); die Gitarre (Gitarren); der Fußball (Fußbälle) = calcio; pallone da calcio; die Sprache (Sprachen); *ein bisschen* | gut, kochen, deutsch, sprechen, sehr | C F T R L D P |
| `ins-kino` | Voglio andare al cinema | So dire che cosa voglio fare stasera e se una cosa è interessante o noiosa. | public | N `modal-wollen` | (12) wollen; das Kino (Kinos); der Film (Filme); das Theater (Theater); das Konzert (Konzerte); das Museum (Museen); die Musik (no pl.); der Sport (no pl.); hören; besuchen = visitare; andare a trovare; interessant; langweilig | gehen, sehen, abend, gern, am | C F T R L D G |
| `ich-muss-lernen` | Purtroppo devo studiare | So dire che cosa devo fare e perché non ho tempo. | education | N `modal-muessen`; `sound-ue` | (12) müssen; leider; noch; die Hausaufgabe (Hausaufgaben); die Prüfung (Prüfungen); putzen; das Zimmer (Zimmer); das Geschirr (no pl.); die Wäsche (no pl.); spülen; fertig; schnell | lernen, aufraeumen, waschen, zeit, heute | C F T R L D G |
| `darf-ich` | Posso? È permesso? | So chiedere un permesso e capire un divieto. | public | N `modal-duerfen` | (12) dürfen; verboten; erlaubt; rauchen; parken; warten; telefonieren; fotografieren; öffnen; schließen; laut; leise | hier, nicht, fenster, tuer, museum | C F T R L D M |
| `kommst-du-mit` | Vieni anche tu? | So invitare un amico, accettare e rifiutare con un motivo. | personal | N `coordinating-conjunctions` | (12) ein·laden; mit·kommen; treffen = incontrare; die Einladung (Einladungen); die Party (Partys); die Lust (no pl.); der Spaß (no pl.); denn; vielleicht; natürlich; *Viel Spaß!*; *Tut mir leid* | aber, oder, und, wollen, muessen, samstag, leider | C F T R L D P |

### Unit 8: `zu-hause`, A casa

5 lessons, 58 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `meine-wohnung` | C'è un balcone? | So dire quali stanze ci sono nella mia casa e com'è. | personal | N `es-gibt` | (12) *es gibt*; die Wohnung (Wohnungen); die Küche (Küchen); das Bad (Bäder); das Schlafzimmer (Schlafzimmer); das Wohnzimmer (Wohnzimmer); der Balkon (Balkons) [?]; der Garten (Gärten); der Keller (Keller); die Miete (Mieten); hell; dunkel | zimmer, kein, gross, teuer, haus | C F T R L G D |
| `im-wohnzimmer` | Nel soggiorno | So dire in quale stanza si trova una cosa. | personal | N `dative-in-location` | (12) in; im; das Sofa (Sofas); der Schrank (Schränke); das Regal (Regale); der Spiegel (Spiegel); der Teppich (Teppiche); der Herd (Herde); der Kühlschrank (Kühlschränke); die Waschmaschine (Waschmaschinen); stehen = stare in piedi; essere (in verticale); liegen = stare sdraiato; essere (in orizzontale) | wo, kueche, bad, wohnzimmer, milch | C F T R L G D |
| `wo-ist-die-katze` | Dov'è il gatto? | So dire dove si trova una cosa: sopra, sotto, accanto, dietro. | personal | N `two-way-prepositions-wo` | (12) auf = su; unter; neben; hinter; über = sopra, senza contatto; zwischen; an = a, vicino a contatto; der Boden (Böden); die Wand (Wände); die Ecke (Ecken); sitzen; hängen | katze, vor, tisch, sofa, bild, schluessel | C F T R L D M |
| `der-schreibtisch` | Due parole in una | So capire una parola composta e trovarne il genere. | personal | N `compound-nouns`; `sound-compound-stress` | (11) der Schreibtisch (Schreibtische); der Kleiderschrank (Kleiderschränke); der Wohnungsschlüssel (Wohnungsschlüssel); die Haustür (Haustüren); die Tischlampe (Tischlampen); die Kaffeemaschine (Kaffeemaschinen); die Teetasse (Teetassen); das Badezimmer (Badezimmer); das Kinderzimmer (Kinderzimmer); das Bücherregal (Bücherregale); das Kochbuch (Kochbücher) | schreiben, tisch, schrank, zimmer, regal | C F T L G D P |
| `ich-finde-ihn-schoen` | Lo trovo bello | So dire che cosa penso di un mobile senza ripeterne il nome. | personal | N `accusative-pronouns` | (11) finden = trovare; pensare di; mich; dich; ihn; uns; euch; Möbel (pl. only) [?]; bequem; praktisch; modern; hässlich | es, sie-she, schoen, teppich, sofa, kaufen | C F T R L D |

### Unit 9: `unterwegs`, In giro per la città

6 lessons, 69 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `mit-dem-bus` | Con l'autobus o a piedi | So dire con quale mezzo vado in un posto. | public | N `dative-prepositions` | (12) zu; der Bus (Busse); der Zug (Züge); das Fahrrad (Fahrräder); das Motorrad (Motorräder); die Straßenbahn (Straßenbahnen); die U-Bahn (U-Bahnen); das Flugzeug (Flugzeuge); das Taxi (Taxis); der Bahnhof (Bahnhöfe); fliegen; *zu Fuß* | mit, fahren, gehen, auto, arbeit | C F T R L G D |
| `in-die-stadt` | Dove vai? | So dire dove vado: in centro, a scuola, al parco. | public | N `two-way-prepositions-wohin` | (12) wohin; die Stadt (Städte); die Schule (Schulen); der Park (Parks); der Markt (Märkte); der Supermarkt (Supermärkte); die Bäckerei (Bäckereien); die Apotheke (Apotheken); die Bank (Banken) = banca; die Post (no pl.); die Kirche (Kirchen); die Bibliothek (Bibliotheken) | in, gehen, wo, kino, brot | C F T R L G M |
| `nach-dem-weg-fragen` | Scusi, dov'è la stazione? | So chiedere la strada a un passante e capire la risposta. | public | N `imperative-sie` | (11) *Entschuldigung*; der Weg (Wege); rechts; links; geradeaus; ab·biegen; die Ampel (Ampeln); die Kreuzung (Kreuzungen); weit; nah; *in der Nähe* | bahnhof, strasse, nehmen, dann, hier | C F T R L D P |
| `am-bahnhof` | In stazione | So comprare un biglietto e capire quando parte e arriva il treno. | public | N `nach-zu-in-destinations` | (12) nach = verso, a (città e paesi) `nach-place`; ab·fahren; an·kommen; um·steigen; ein·steigen; aus·steigen; die Fahrkarte (Fahrkarten); das Gleis (Gleise); die Verspätung (Verspätungen); der Flughafen (Flughäfen); *nach Hause*; *zu Hause* | zug, zu, um, italien, wohin | C F T R L D G |
| `welcher-bus` | Quale autobus? | So chiedere quale autobus o quale fermata e orientarmi con una pianta. | public | N `question-welcher` | (12) welcher; die Linie (Linien); die Haltestelle (Haltestellen); der Stadtplan (Stadtpläne); der Platz (Plätze) = piazza; posto; das Rathaus (Rathäuser); der Turm (Türme); die Brücke (Brücken); das Schiff (Schiffe); der Tourist (Touristen); suchen; zeigen | bus, aussteigen, ampel, links, moechten | C F T R L G D |
| `im-buero` | Una giornata al lavoro | So raccontare come vado al lavoro e che cosa faccio in ufficio. | work | N `time-manner-place` | (10) die Firma (Firmen) = ditta; der Chef (Chefs); die Chefin (Chefinnen); der Kollege (Kollegen); die Kollegin (Kolleginnen); die Besprechung (Besprechungen); die Pause (Pausen); beginnen; dauern; *jeden Tag* | buero, strassenbahn, frueh, mittag, anrufen, e-mail | C F T R L D G |

### Unit 10: `einkaufen`, Vestiti e regali

5 lessons, 59 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `was-traegst-du` | Che cosa ti metti? | So dire che vestiti porto e che cosa mi metto. | personal | R `accusative-masculine` | (12) tragen = portare; indossare; an·ziehen; die Kleidung (no pl.); das Hemd (Hemden); die Hose (Hosen); der Rock (Röcke); das Kleid (Kleider); die Jacke (Jacken); der Mantel (Mäntel); der Pullover (Pullover); das T-Shirt (T-Shirts); der Schuh (Schuhe) | ein, kein, heute, kleiderschrank, ihn | C F T R L G D |
| `welche-farbe` | Di che colore è? | So dire di che colore è una cosa. | personal | R `adjective-after-sein` | (12) die Farbe (Farben); rot; blau; gelb; grün; schwarz; weiß; grau; braun; rosa; orange; bunt | welcher, hemd, hose, auto, finden | C F T R L D P M |
| `das-gefaellt-mir` | Mi piace, mi sta bene | So dire se un vestito mi piace, se mi va bene e chiedere aiuto. | public | N `dative-pronouns` | (11) mir; dir; ihm; Ihnen = a Lei; gefallen; passen; gehören; helfen; die Größe (Größen) = taglia; grandezza; eng; lang | jacke, schuh, kurz, schoen, und-dir | C F T R L D |
| `im-geschaeft` | In negozio | So provare un vestito, pagare e chiedere di cambiarlo. | public | N `demonstrative-dieser` | (12) dieser; das Geschäft (Geschäfte); das Kaufhaus (Kaufhäuser); das Angebot (Angebote); die Kasse (Kassen); die Karte (Karten) = carta; die Tüte (Tüten); an·probieren; um·tauschen; bar = in contanti; geöffnet; geschlossen | welcher, kosten, pullover, moechten, koennen | C F T R L D G |
| `ein-geschenk` | Un regalo per il compleanno | So dire a chi regalo una cosa. | personal | N `dative-indirect-object` | (12) schenken; geben; bringen; schicken; das Geschenk (Geschenke); der Geburtstag (Geburtstage); die Blume (Blumen); die Schokolade (Schokoladen) [?]; das Parfüm (Parfüms) [?]; das Spielzeug (Spielzeuge) [?]; der Ring (Ringe); der Brief (Briefe) | mutter, freund, mein, mir, ihr-possessive | C F T R L G D |

### Unit 11: `gesundheit`, Salute e appuntamenti

5 lessons, 59 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `mein-kopf-tut-weh` | Mi fa male la testa | So dire quale parte del corpo mi fa male. | personal | R `dative-pronouns` | (12) der Körper (Körper); der Kopf (Köpfe); der Bauch (Bäuche); der Rücken (Rücken); der Arm (Arme); die Hand (Hände); das Bein (Beine); der Fuß (Füße); das Auge (Augen); das Ohr (Ohren); der Zahn (Zähne); weh·tun | mir, dir, mein, zu-fuss, leider | C F T R L G D |
| `seit-gestern-krank` | Sono malato da ieri | So dire al medico che cosa ho e da quanto tempo. | public | N `seit-present` | (12) seit; gestern; krank; gesund; das Fieber (no pl.); der Husten (no pl.); der Schnupfen (no pl.); die Erkältung (Erkältungen); der Schmerz (Schmerzen); der Hals (Hälse); die Praxis (Praxen) = studio medico; das Rezept (Rezepte) | haben, arzt, tag, woche, wehtun | C F T R L D G |
| `trink-viel-tee` | Riposati e bevi molto! | So dare un consiglio a un amico che sta male. | personal | N `imperative-du-ihr`; `sound-r` | (11) bleiben; vergessen; auf·passen; die Tablette (Tabletten); das Medikament (Medikamente); die Luft (no pl.); frisch; vorsichtig; langsam; mehr; *Gute Besserung!* | trinken, nehmen, schlafen, zu-hause, tee | C F T R L D P |
| `der-arzt-sagt` | Il medico dice che devo... | So riferire il consiglio di un medico. | public | N `modal-sollen` | (12) sollen; sagen; der Patient (Patienten); die Patientin (Patientinnen); das Krankenhaus (Krankenhäuser); die Gesundheit (no pl.); die Nase (Nasen); der Stress (no pl.); weniger; einmal = una volta; täglich; wichtig | tablette, bleiben, sport, rauchen, mehr | C F T R L D G |
| `einen-termin-machen` | Prendere un appuntamento | So prendere, spostare e disdire un appuntamento al telefono. | public | R `time-prepositions` | (12) der Termin (Termine); der Kalender (Kalender); die Uhrzeit (Uhrzeiten); von; bis; frei; möglich; ab·sagen; verschieben; *Einen Moment, bitte!*; *Das passt mir gut*; *Auf Wiederhören* | wann, am, um, montag, koennen, passen | C F T R L D P |

### Unit 12: `feste-und-reisen`, Feste, tempo e viaggi

6 lessons, 72 new items.

| Lesson | Title | canDo | Topic | Grammar tag | New items | Recycled items | Types |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `im-januar` | I mesi | So dire in che mese succede una cosa. | personal | N `time-preposition-im` | (12) der Januar (Januare); der Februar (Februare); der März (Märze); der April (Aprile); der Mai (Maie); der Juni (Junis); der Juli (Julis); der August (Auguste); der September (September); der Oktober (Oktober); der November (November); der Dezember (Dezember) | im, geburtstag, wann, haben, jahr | C F T R L D P |
| `der-dritte-mai` | Date e feste | So dire una data e fare gli auguri. | personal | N `ordinals-dates` | (12) das Datum (Daten); erste; dritte; siebte; das Fest (Feste); feiern; gratulieren; Weihnachten [?]; Ostern [?]; Silvester [?]; *Herzlichen Glückwunsch!*; *Frohe Weihnachten!* | mai, am, geburtstag, geschenk, party | C F T R L D P |
| `wie-ist-das-wetter` | Che tempo fa? | So dire che tempo fa e parlare delle stagioni. | public | N `impersonal-es` | (12) das Wetter (no pl.); regnen; schneien; warm; heiß; kalt; windig; sonnig; der Frühling (Frühlinge); der Sommer (Sommer); der Herbst (Herbste); der Winter (Winter) | es, im, heute, januar | C F T R L D M |
| `ich-war-am-meer` | Dove eri? | So dire dov'ero in vacanza e com'era. | personal | N `preterite-war-hatte` | (12) der Urlaub (Urlaube); die Reise (Reisen); das Meer (Meere); der Strand (Strände); der Berg (Berge); der See (Seen) = lago; das Hotel (Hotels); der Koffer (Koffer); toll; voll; leer; *letzte Woche* | gestern, sein, haben, wetter, an | C F T R L D G |
| `ich-habe-gepackt` | Che cosa hai fatto? | So raccontare che cosa ho fatto ieri. | personal | N `perfect-haben` | (12) schon; *noch nicht*; etwas; nichts; alles; fragen; antworten; lachen; packen; der Ausflug (Ausflüge); Ferien (pl. only); die Postkarte (Postkarten) | machen, kaufen, spielen, koffer, gestern | C F T R L D |
| `ich-bin-gefahren` | Dove sei andato? | So raccontare un viaggio: dove sono andato e che cosa è successo. | personal | N `perfect-sein` | (12) reisen; passieren; fallen; wieder; vorgestern; das Ausland (no pl.); die Grenze (Grenzen); die Insel (Inseln); der Wald (Wälder); der Pass (Pässe); *Was ist passiert?*; *Gute Reise!* | fahren, gehen, kommen, bleiben, fliegen, nach-place | C F T R L D P |

## 4. Typical errors of Italian speakers, per unit

The exercises of each unit must aim at these: as distractors of a `choice`, as `others` / `distinct` of a typed answer, and in the explanation. Wrong forms are quoted on purpose.

**Unit 1 `kennenlernen`** (recycle, do not rewrite): `Ich bin gut` for "sto bene"; no subject; `sie` / `Sie`; w read as an Italian w.

**Unit 2 `wer-bist-du`**

- `Ich habe 20 Jahre` for `Ich bin 20 Jahre alt` (avere/essere).
- `zwanzigeins` for `einundzwanzig`: the units come first.
- `Ich bin ein Lehrer`, from "sono un insegnante" or "faccio il ...": the profession takes no article.
- Dropped subject (`Lerne Deutsch`) and the -t of `er lernt` forgotten.
- `ihr` (voi) and `Sie` (Lei) mixed up: Italian "voi" is not the polite form in German.
- z read as Italian voiced z; ei/ie swapped (`drei` / `vier`).
- False friend: `Firma` is not "firma" (signature; that is `Unterschrift`). The word itself comes in unit 9, but a form invites the error here.

**Unit 3 `meine-sachen`**

- Gender copied from Italian: `die Stuhl` (la sedia), `die Schlüssel` (la chiave), `der Uhr` (l'orologio), `der Buch` (il libro). Neuter has no Italian model, so every noun is drilled with its article.
- `Ich bin Hunger` or `Ich habe der Hunger`: `Ich habe Hunger` works like Italian "ho fame"; no article.
- `Ich habe nicht Zeit` for `Ich habe keine Zeit`; double negation `Ich habe nicht kein Geld`.
- `nicht` put before the verb as in Italian "non": `Ich nicht komme`.
- Plural made with -i/-e by analogy; plural learned without its umlaut (`die Manner`).
- h not pronounced (`Haus` read "aus", which is another word).
- `Das sind` with a plural: `Das ist zwei Hunde`.

**Unit 4 `meine-familie`**

- `die meine Mutter`: Italian "la mia"; German has no article before a possessive.
- `sein` / `ihr` chosen by the thing owned (Italian suo/sua) instead of by the owner: `Annas sein Bruder`, `Anna und seine Bruder`.
- `Eltern` are the parents (genitori), not "parenti" (`Verwandte`).
- `Der Bruder von Anna` is understood but heavy; `Anna's Bruder` with an apostrophe is not the form taught.
- Adjective agreed after sein (`Sie ist nette`): it does not change.
- `das Mädchen` is neuter although it is a girl; `ihr` has four jobs (voi, di lei, di loro, Suo).
- Two ch sounds: `Tochter` against `Mädchen`.

**Unit 5 `essen-und-trinken`**

- `Ich trinke der Tee`: only the masculine changes (`den`, `einen`); Italian has no model for it.
- `ein Kilo von Äpfel`, `ein Glas von Wasser`: no word for "di".
- `Ich liebe Pizza` / `Mir gefällt Pizza` for food: the everyday form is verb + `gern`.
- `Ich möchte trinken einen Tee`: the infinitive goes last.
- `du esst`, `er nehmt`: vowel change in du and er only.
- `Obst` and `Gemüse` are singular; `Nudeln` is plural.
- False friends: `Kuchen` (torta) is not `Küche` (cucina); "il burro" is `die Butter`.

**Unit 6 `mein-tag`**

- `halb acht` read as 8:30: it is 7:30.
- `Ich aufstehe um sieben`: the prefix goes to the end.
- `Dann ich gehe`, `Am Montag ich arbeite`: Italian keeps subject + verb, German keeps the verb second.
- Article with days: `der Montag` for "il lunedì"; German says `am Montag`.
- `gehen` used for every "andare": by vehicle it is `fahren`.
- `Ich rufe meiner Mutter an`, from "telefono a mia madre": `anrufen` takes the accusative (`Ich rufe meine Mutter an`).
- `er fahrt`, `er schlaft` without the umlaut.
- `morgen` (domani) and `der Morgen` (la mattina); `Uhr` (ore) and `Stunde` (ora, 60 minuti).

**Unit 7 `freizeit`**

- `Ich kann schwimmen gut`: the infinitive closes the sentence, everything else stays inside.
- `er kannt`, `er willt`: no -t in er of a modal.
- `Du musst nicht rauchen` for "non devi fumare": `nicht müssen` means "non è necessario"; a ban is `nicht dürfen`.
- `können` against "sapere": "so nuotare" is `Ich kann schwimmen`, not `Ich weiß schwimmen`.
- `Ich spiele das Klavier`: no article with instruments and sports.
- `Ich will` as a request is rude: `Ich möchte`.
- Verb moved after `denn` and `aber`: they do not count as position one.

**Unit 8 `zu-hause`**

- `Es ist ein Balkon` for "c'è": existence is `es gibt` + accusative.
- `in der Küche` against `in die Küche`: this unit has only the place (dove?), so the dative; the movement comes in unterwegs.
- `im` used for every gender: `im Küche`.
- Gender of a compound taken from its first word: `die Haustür` from `das Haus`; the last word decides.
- `stehen` / `liegen` for a plain "essere".
- A thing called `es` because it is a thing: `der Tisch` is `er` / `ihn`, `die Lampe` is `sie`.
- False friends: `die Miete` is the rent (affitto), not "mietere"; `der Keller` is the cellar; `der Herd` is the cooker.

**Unit 9 `unterwegs`**

- `Ich gehe mit dem Bus` for `Ich fahre mit dem Bus`; `mit den Bus` for `mit dem Bus`.
- `Ich bin ins Kino` / `Ich gehe im Kino`: wo + dative, wohin + accusative; Italian "in" does both.
- `Ich fahre in Berlin`, `Ich gehe zu Hause`: "a" and "in" split into `nach`, `zu`, `in`; `nach Hause` (verso casa), `zu Hause` (a casa).
- Imperative without `Sie`: `Gehen geradeaus!`.
- Place before time: Italian "vado a Berlino domani" gives `Ich fahre nach Berlin morgen`; German puts time first.
- False friends: `die Firma` is the company; `die Post` is the post office; `der Platz` also "posto".

**Unit 10 `einkaufen`**

- `die Hosen` for one pair of trousers: `die Hose` is singular.
- Colour agreed after sein (`Die Jacke ist rote`): not at A1; an adjective before the noun is A2.
- `Ich gefalle die Jacke` for "mi piace la giacca": the thing is the subject, the person is the dative; food keeps `gern` / `schmecken`.
- `Ich helfe dich`: `helfen` takes the dative ("lo aiuto" is an accusative in Italian).
- `Ich schenke meine Mutter Blumen`: the person needs `meiner`.
- Only the ending shows the case: `dieser` / `diesen` / `diese` / `dieses`.
- False friends: `bar` is "in contanti", not a café; `das Angebot` is an offer; `die Karte` depends on the place.

**Unit 11 `gesundheit`**

- `Ich habe Schmerzen an der Kopf`: `Mein Kopf tut weh` or `Mir tut der Kopf weh`.
- `von zwei Tagen` for "da due giorni": it is `seit zwei Tagen`, with the present as in Italian.
- `Trinkst!`, `Du trink!`: the du imperative drops -st and the pronoun; `Nimm!` keeps the vowel change, `Schlaf!` does not.
- `müssen` for every "dovere": the advice of another person is `sollen`.
- `er sollt`: no -t, as in the other modals.
- False friends: `die Praxis` is the surgery (studio medico); `kalt` and `Erkältung`; `der Termin` is an appointment, not "termine" (end).
- `Gesundheit!` after a sneeze, `Gute Besserung!` to someone ill.

**Unit 12 `feste-und-reisen`**

- `in Januar` for `im Januar`; the day of the month with a cardinal: `am drei Mai` for `am dritten Mai`.
- `kalt` is cold: it looks like Italian "caldo" (which is `warm` / `heiß`). The strongest false friend of the level.
- `Es macht kalt` for "fa freddo": `Es ist kalt`.
- "Sono stato" rendered with a perfect (`Ich habe gewesen`): the form to teach is `Ich war`.
- `Ich habe dem Lehrer gefragt`, from "ho chiesto al": `fragen` takes the accusative (`den Lehrer`).
- Participle next to the auxiliary: `Ich habe gekauft ein Buch`; it closes the sentence.
- Auxiliary copied from Italian: usually right with movement, but `Der Film hat begonnen` ("è cominciato"), `Es hat gekostet` ("è costato"), `Das Essen hat geschmeckt`; and `Ich bin geschwommen` ("ho nuotato").
- Participle agreed as in Italian ("è andata"): `Sie ist gegangen` never changes.

## 5. Production batches

The order of the batches is the order of the units: an exercise may only use words of this or an earlier lesson, and a sense suffix is refused until the lemma's first sense exists. One batch is one author run, one validator run, one second pass by another reader with a fresh context, one id lock.

| Batch | Units | Lessons | What the second pass must look at |
| --- | --- | --- | --- |
| 1 | wer-bist-du, meine-sachen | 11 | Every article and plural. Number words. `kein` only with nominative, or a feminine, neuter or plural object: the masculine accusative is not known yet. That `sie` / `Sie` / `ihr` prompts say which person is meant. |
| 2 | meine-familie, essen-und-trinken | 10 | Owner of sein / ihr clear in every prompt. All masculine objects in the accusative. No attributive adjective. `Kilo`, `Gramm`, `Euro` unchanged after a number. Several valid translations for "mi piace". |
| 3 | mein-tag, freizeit | 10 | Every `reorder` with a time word has both orders in `orders`. halb and Viertel. Prefix at the end. nicht müssen / nicht dürfen. The place of `nicht` before an infinitive or a prefix. |
| 4 | zu-hause, unterwegs | 11 | Every preposition with its case and contraction (im, am, ins, zum, zur). wo / wohin. Natural choice of nach / zu / in. liegen / stehen for the object named. Gender of compounds. |
| 5 | einkaufen, gesundheit | 10 | Dative forms, subject of gefallen, du imperatives (nimm, vergiss; schlaf). No medical advice stated as fact; prices plausible. `lang` (length) and `lange` (time) kept apart. |
| 6 | feste-und-reisen, the idiom deck, 4 or more A1 placement items | 6 | haben or sein in every perfect, participles, no separable or be- perfect used before A2 except as a fixed phrase. Ordinal endings. Register, literal sense and Italian equivalent of each idiom. |

After batch 6, read all of A1 once in order: recycled words present, no sentence used twice, right options spread over the positions, grammar tag right in every lesson.

### 5.1 Forms to confirm in the second pass

The German below was checked by the author of this syllabus (a language model), not against a dictionary. Nothing is known to be wrong. These have variants or an unusual form:

- `Kilo` (Kilos) and `Gramm` (Gramme), `Euro` (Euros), `Cent` (Cents): no ending after a number (`zwei Kilo`, `zehn Euro`).
- `Balkon`: Balkons or Balkone. `Pizza`: Pizzas or Pizzen. `Parfüm`: Parfüms or Parfüme. The format holds one plural.
- `Käse`: the plural Käse is rare (Käsesorten is usual). `Spielzeug`: the singular is mostly collective. `Schokolade`: the plural means kinds or bars.
- `E-Mail`: feminine in Germany, also neuter in Austria and Switzerland. The schema can store it as `alsoGender`.
- `Möbel`: taught as plural only; a singular `das Möbel` exists.
- `Weihnachten`, `Ostern`, `Silvester`: used with no article; stored as `other` (section 6).
- Months: their plurals exist but are hardly used. `null` would also be defensible.
- `Junge`, `Mensch`, `Nachbar`, `Kollege`, `Student`, `Patient`, `Tourist`, `Herr` take -n / -en outside the nominative (`den Studenten`). Up to unit 4 use them only as subject; afterwards avoid the accusative and dative singular, or explain it.
- `stehen`, `liegen`, `sitzen`: perfect with haben in the standard of Germany, with sein in the south, Austria and Switzerland. `schwimmen`: sein is the usual form.

### 5.2 Verb forms

Only `separable` is required at A1. An item is written once for the whole course, and unit 12 needs participles, so write all fields now. Verbs with an irregular form, sein, or a spelling change; `present` lists the irregular persons.

| Verb | Auxiliary | Participle | Preterite (er) | Present |
| --- | --- | --- | --- | --- |
| arbeiten | hat | gearbeitet | arbeitete | du arbeitest, er/ihr arbeitet |
| schreiben | hat | geschrieben | schrieb | regular |
| haben | hat | gehabt | hatte | du hast, er hat |
| trinken | hat | getrunken | trank | regular |
| essen | hat | gegessen | aß | du/er isst |
| nehmen | hat | genommen | nahm | du nimmst, er nimmt |
| sprechen | hat | gesprochen | sprach | du sprichst, er spricht |
| lesen | hat | gelesen | las | du/er liest |
| sehen | hat | gesehen | sah | du siehst, er sieht |
| möchten | - | - | - | ich/er möchte, du möchtest, ihr möchtet (form of mögen; no participle to teach) |
| kosten | hat | gekostet | kostete | er kostet |
| auf·stehen | ist | aufgestanden | stand auf | regular |
| auf·wachen | ist | aufgewacht | wachte auf | regular |
| an·rufen | hat | angerufen | rief an | regular |
| fern·sehen | hat | ferngesehen | sah fern | du siehst fern, er sieht fern |
| aus·gehen | ist | ausgegangen | ging aus | regular |
| schlafen | hat | geschlafen | schlief | du schläfst, er schläft |
| fahren | ist | gefahren | fuhr | du fährst, er fährt |
| gehen | ist | gegangen | ging | regular |
| laufen | ist | gelaufen | lief | du läufst, er läuft |
| waschen | hat | gewaschen | wusch | du wäschst, er wäscht |
| an·fangen | hat | angefangen | fing an | du fängst an, er fängt an |
| können | hat | gekonnt | konnte | ich/er kann, du kannst |
| schwimmen | ist | geschwommen | schwamm | regular |
| tanzen | hat | getanzt | tanzte | du tanzt |
| singen | hat | gesungen | sang | regular |
| wandern | ist | gewandert | wanderte | ich wandere |
| wollen | hat | gewollt | wollte | ich/er will, du willst |
| besuchen | hat | besucht | besuchte | regular |
| müssen | hat | gemusst | musste | ich/er muss, du musst |
| putzen | hat | geputzt | putzte | du putzt |
| dürfen | hat | gedurft | durfte | ich/er darf, du darfst |
| warten | hat | gewartet | wartete | du wartest, er wartet |
| öffnen | hat | geöffnet | öffnete | du öffnest, er öffnet |
| schließen | hat | geschlossen | schloss | du schließt |
| ein·laden | hat | eingeladen | lud ein | du lädst ein, er lädt ein |
| mit·kommen | ist | mitgekommen | kam mit | regular |
| treffen | hat | getroffen | traf | du triffst, er trifft |
| stehen | hat | gestanden | stand | regular |
| liegen | hat | gelegen | lag | regular |
| sitzen | hat | gesessen | saß | du sitzt |
| hängen | hat | gehangen | hing | regular |
| finden | hat | gefunden | fand | du findest, er findet |
| fliegen | ist | geflogen | flog | regular |
| ab·biegen | ist | abgebogen | bog ab | regular |
| ab·fahren | ist | abgefahren | fuhr ab | du fährst ab, er fährt ab |
| an·kommen | ist | angekommen | kam an | regular |
| um·steigen | ist | umgestiegen | stieg um | regular |
| ein·steigen | ist | eingestiegen | stieg ein | regular |
| aus·steigen | ist | ausgestiegen | stieg aus | regular |
| beginnen | hat | begonnen | begann | regular |
| dauern | hat | gedauert | dauerte | regular |
| tragen | hat | getragen | trug | du trägst, er trägt |
| an·ziehen | hat | angezogen | zog an | regular |
| gefallen | hat | gefallen | gefiel | du gefällst, er gefällt |
| passen | hat | gepasst | passte | du passt |
| gehören | hat | gehört | gehörte | regular |
| helfen | hat | geholfen | half | du hilfst, er hilft |
| an·probieren | hat | anprobiert | probierte an | regular |
| geben | hat | gegeben | gab | du gibst, er gibt |
| bringen | hat | gebracht | brachte | regular |
| weh·tun | hat | wehgetan | tat weh | er tut weh |
| bleiben | ist | geblieben | blieb | regular |
| vergessen | hat | vergessen | vergaß | du/er vergisst |
| auf·passen | hat | aufgepasst | passte auf | du passt auf |
| sollen | hat | gesollt | sollte | ich/er soll, du sollst |
| verschieben | hat | verschoben | verschob | regular |
| feiern | hat | gefeiert | feierte | ich feiere |
| regnen | hat | geregnet | regnete | es regnet |
| antworten | hat | geantwortet | antwortete | du antwortest, er antwortet |
| reisen | ist | gereist | reiste | du reist |
| passieren | ist | passiert | passierte | regular |
| fallen | ist | gefallen | fiel | du fällst, er fällt |

Regular, with haben: lernen, machen, leben, studieren, buchstabieren, lieben, kaufen, brauchen, kochen, schmecken, auf·hören, auf·räumen, ein·kaufen, spielen, hören, spülen, rauchen, parken, telefonieren, fotografieren, suchen, zeigen, um·tauschen, schenken, schicken, sagen, ab·sagen, gratulieren, schneien, fragen, lachen, packen. Participle ge-...-t (lernen, gelernt), prefix first when separable (einkaufen, eingekauft), no ge- for studieren, buchstabieren, telefonieren, fotografieren, gratulieren.

## 6. Format gaps and open questions

### Gaps in the format

1. **Grammar tag: blocks grouping mistakes by topic.** `lesson.grammar` is free Italian text shown to the learner, and the schema refuses an unknown key. Needed before batch 1: a `grammarTag` on the lesson, a list of the allowed tags with their Italian label (this spine), a validator check, and the tag in the lesson header. Optional on an exercise too, for one that recycles another point; without it a mistake counts for its lesson's tag. Reading is tolerant, so older apps keep working. The five pilot lessons need the field added; their text does not change.
2. **Nouns with no article.** German nouns must have a gender and the card then shows an article: "das Italien", "das Deutsch", "das Weihnachten". Workaround used here: `pos: other`, no gender. It loses nothing at A1 but labels countries as "other". Better: a flag for a noun used without an article. Not blocking.
3. **One plural only.** Balkons / Balkone and the like cannot both be stored. Put the second form in the exercise's `answers`. Not blocking.
4. **Masculine and feminine professions are two items.** `der Lehrer` / `die Lehrerin` have no link, so they cost two of the 12 places. Accepted here for the first four pairs and for Nachbar, Chef, Kollege, Patient, Freund.
5. **Idioms have no unit.** The deck is one file per level, and `theme` is the heading the Idioms screen groups by, so it cannot hold the unit. All 30 are open from day one, and the idiom of the day can show one from unit 12 to a beginner. Not blocking: the order in the file can follow the units. The skill says idiom exercises sit "only in a deck's exercises", but the deck schema has none: they have to sit in a lesson, where the validator accepts them.
6. **The skill file is out of date on match and reading.** It says the app skips them; the lesson player in the repository has a screen for both. Until someone confirms it on a phone, plan at least 10 exercises and 4 types without counting them, as the tables do.
7. **Polite forms.** `present` has no person for `Sie`; it equals `sie` (plural), so nothing is missing, but the author must not add one (the validator refuses it).

### Licence point to confirm

The contents pages on the COERLL site carry a footer that says CC BY-NC-ND 3.0, not the CC BY 4.0 named for the 2nd edition of 2017. This syllabus uses only the order of topics. Before any text of the book is adapted, read the licence page inside the 2017 PDF and keep a copy of it; I did not open the PDF.


## 7. Check result

A script reads the data behind these tables, the pilot's `ids.lock.json` and the format's rules.

- 677 new items, 40 in the lock, 717 together: **no id twice, no word introduced twice, none already in the pilot**.
- Senses of one lemma, all with a suffix on the later one: `sie-they` (beside `sie-formal`, `sie-she`), `sein-possessive` (beside `sein`), `ihr-possessive` and `ihr-formal` (beside `ihr`), `morgen-tomorrow` (beside `morgen`), `nach-place` (beside `nach`). No other id has a suffix, and no suffix appears before the bare lemma is published.
- 63 lesson slugs, all different; none is the start of another, so an exercise id names one lesson.
- Every lesson has 6 to 12 new items and at least 4 types without match. Every recycled word and grammar point is introduced earlier. Every tag is introduced once, after what it depends on, and recycled at least once, except `perfect-sein`, the last lesson.
- The repository's own schema and id, lock and item checks were run read-only on the pilot plus these units, with placeholder sentences: 0 errors. A control run with an added duplicate and a needless suffix reported both.

Not checked by script: genders, plurals and verb forms (sections 5.1 and 5.2).
