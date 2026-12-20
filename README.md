# Language Practice (Dominevo addon)

A native app for the Dominevo viewer shell that teaches a language. The addon ships an `rn-plugin` app
(`app-source` capability) and a small backend on the hub; the phone downloads lesson modules and keeps
working offline.

Package: `@apocaliss92/dominevo-addon-language-practice`. Addon id: `language-practice`. Planning: #1396.

## What it does

- **Learn**: units and lessons of the downloaded modules, the CEFR level (A1 to C2), the streak, the placement test.
- **Review**: spaced repetition of the words met in lessons (FSRS-5, default weights, 90% retention).
- **Downloads**: one module per language pair and level, size known before the download, remove, update when a newer version is on the hub.
- **More**: an optional extra lesson written by the hub's language model; the language when more than one pair is downloaded; the sync state.
- **Settings** (added by the kit): the daily reminder, time and days.

A language pair `en-it` is "I speak English, I learn Italian": prompts and explanations are in `from`, the exercises teach `to`.

Generating or extending content: follow `.claude/skills/generate-language-content/SKILL.md`.

## Layout

| Path | What |
| --- | --- |
| `content/modules/*.json`, `content/placement/*.json` | The authored modules. Validated against `src/shared/content-schema.ts`. |
| `scripts/build-content.ts` | Validates, checks the variety matrix, computes sizes, writes `dist/content` (catalog, modules, placement). `npm run validate:content` checks without writing. |
| `src/content-build/generation-hook.ts` | The LLM generation hook for new modules. It names the contract (`ContentGenerator`) and calls no model: `notConfiguredGenerator` refuses by name. |
| `src/shared/` | Pure logic shared by hub, app and tests: FSRS, answer checking, placement, progress and its merge, the content schema. |
| `src/hub/` | The backend: routes, the per-user progress store, the reminder rule, the extra lesson. |
| `src/rn-app/` | The app. Only host modules are imported (`react`, `react-native`, `@dominevo/viewer-kit`); the pure logic is inlined by the build. |

Content variety follows the matrix level x skill x topic x grammar: every lesson names its skill (reading, listening, writing, speaking), its topic (personal, public, work, education) and a grammar point, and the build prints how many skill x topic cells each level covers.

## Backend routes (`/addon/language-practice/backend/...`, hub login required)

`GET catalog`, `GET modules/<id>`, `GET placement/<id>`, `GET progress?pair=`, `PUT progress`, `POST extra-lesson`. Content is read from `dist/content`; progress is one row per (user, pair) in the addon's own collection `language-practice:progress` (`declareCollection`). The caller is the id the hub puts in the `x-dominevo-user-id` header. Modules are plain bytes with a known `Content-Length`, never base64 on a capability method.

## Build, test, deploy

```bash
npm install              # in this repo only
npm test                 # vitest, no server needed
npm run build            # typecheck, vite (addon), build:content, build:app (the two rn bundles)
dominevo deploy .        # to the dev hub, after a build; the addon runs from its deployed copy
```

`vite build` empties `dist/`, so the order is fixed: addon, then content, then the app.

## Known gaps (need work outside this repo)

| Gap | Today | Needs |
| --- | --- | --- |
| Speaking a sentence (listening exercises) | The sentence is shown; `src/rn-app/capabilities.ts` has the flag. | A text to speech host module (for example `expo-speech`) in `viewer/src/plugins/host-modules.ts`, listed in `RN_PLUGIN_HOST_MODULES` and typed in `packages/viewer-kit/index.d.ts`, with a new host API number. |
| Scoring pronunciation | Self-assessed ("I said it out loud"). | A speech recognition host module, same files. |
| Storing modules on the phone | `useKitStorage` (a string key-value store); fine for text modules, not for audio or images. | A file-system host module. |
| Download on Wi-Fi only | The switch is stored, nothing holds a download back. | A network-type API in the kit. |
| Reminder delivery | The addon emits `language-practice/reminder` (payload `userId`, `dueCount`, `title`, `body`) once per learner per local day across all language pairs, with `title` and `body` in the app language the learner had when saving the reminder (English or Italian; English otherwise). The last-reminded day lives in its own collection (`language-practice:reminded`), so sending never rewrites progress. Extra lessons are limited to 5 per learner per hour. | A user-targeted notification target in the notification center (`packages/addon-notifications` or its rule cap), so a rule can send that event to the learner named in `userId`. |
| Removing a user | `ProgressStore.deleteUser(userId)` exists and is tested; nothing calls it. | A user-removal hook for addons in `packages/types` (the way `device-removal-hook` works for devices). |
| Extra lesson availability | The screen learns "no model" from the first refused call. | A cheap "is a model reachable" probe on `ctx.api.llm`. |

## Not covered by a test

`LanguagePracticeAddon.onInitialize` (it needs a hub: `ctx.api.settingsStore`, `ctx.dataPlane`, `ctx.eventBus`). Its parts are tested on their own: the routes on a real HTTP listener, the store against an in-memory door, the reminder tick, the app declaration. Verify it on the dev hub after the first deploy.
