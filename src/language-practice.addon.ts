/**
 * Language Practice: an addon that ships a React Native app into the viewer shell.
 *
 * - `app-source` declares the app (`src/app-source.ts`).
 * - `ctx.dataPlane.serve` hosts the routes (`src/hub/routes.ts`): the content modules the app
 *   downloads, the per-user progress, and the optional AI extra lesson.
 * - Progress lives in this addon's own collection of the settings store (`src/hub/progress-store.ts`).
 * - A minute tick raises `language-practice/reminder` events for learners whose reminder is due; the
 *   notification center delivers them.
 */
import { makeReminderSink } from './hub/reminder-text.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BaseAddon, appSourceCapability, defineAddonEvents, emitAddonEvent, type ProviderRegistration } from '@dominevo/types/addon'
import type { IAppSourceProvider } from '@dominevo/types'
import { z } from 'zod'
import { buildApp } from './app-source.js'
import { buildExtraLessonPrompt, extraLessonFailure, parseExtraLesson } from './hub/extra-lesson.js'
import { ProgressStore, settingsStoreDoor } from './hub/progress-store.js'
import { REMINDER_TICK_MS, runReminderTick } from './hub/reminders.js'
import { loadHubIdMaps } from './hub/content-maps.js'
import { falseFriendsOf } from './hub/dictionary/false-friends.js'
import { createPackDownloads, type PackDownloads } from './hub/dictionary/download.js'
import { holdInstalledPacks, type PackHolder } from './hub/dictionary/install.js'
import { PACK_RELEASE_URL } from './shared/dictionary/manifest.js'
import { createDictionary } from './hub/dictionary/service.js'
import { languageRoutes, type ContentSource, type ExtraLessonResult } from './hub/routes.js'
import { readPluginVersion } from './plugin-version.js'

/** URL namespace of the routes: `/addon/language-practice/backend/*`. */
export const BACKEND_PREFIX = 'backend'

/**
 * Who the hub lets through to the routes. A person with a normal login is admitted by `viewer`; `authenticated` admits an administrator
 * only (and a person with a named feature), so under it a learner who is not an admin got 403 on the catalog and never got past loading.
 * Every per-user route still answers only for the caller id the hub writes into the request.
 */
export const BACKEND_ACCESS = 'viewer'

/** The package root (`dist/..`). The build is ESM, where `__dirname` does not exist. */
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url))
const CONTENT_DIR = join(PACKAGE_DIR, 'dist', 'content')
/** Under the addon's own data folder: where the dictionary packs and their `manifest.json` are installed. They are data under another licence than the package, so they are not in it. */
export const DICTIONARY_DIR = 'dictionary'
/** The built files the hub serves: the catalog, and per pair its placement, id map, grammar spine and each level's index, units and idioms. A file the build writes that is not here is a 404 on the phone. */
export const CONTENT_PATH = /^(catalog|[a-z0-9-]+\/(placement|id-map|grammar)|[a-z0-9-]+\/[a-c][12]\/[a-z0-9-]+)\.json$/

const ReminderPayload = z.object({ userId: z.string(), dueCount: z.number().int(), title: z.string(), body: z.string() })

/** The event kinds the addon tells the hub about (`language-practice/reminder`), so a notification rule can be written on them. */
export const LANGUAGE_PRACTICE_EVENTS = defineAddonEvents({
  reminder: {
    label: { key: 'language-practice:events.reminder', en: 'Practice reminder' },
    description: {
      key: 'language-practice:events.reminder.hint',
      en: 'A learner picked a time to practise and has not practised today. Carries how many words are due for review.',
    },
    group: 'addons',
    payload: ReminderPayload,
    snoozeKey: 'userId',
  },
})

export class LanguagePracticeAddon extends BaseAddon<Record<string, never>> {
  protected override readonly eventKinds = LANGUAGE_PRACTICE_EVENTS
  private timer: ReturnType<typeof setInterval> | null = null
  private packs: PackHolder | null = null
  private downloads: PackDownloads | null = null

  constructor() {
    // Without `super({})` the addon dies at start while the hub still lists it as running.
    super({})
  }

  protected async onInitialize(): Promise<ProviderRegistration[]> {
    const { ctx } = this
    if (readPluginVersion(PACKAGE_DIR) === null) {
      ctx.logger.warn('the app bundles are not built (run `npm run build`): no app is declared')
    }
    const apps: IAppSourceProvider = { listApps: async () => buildApp(readPluginVersion(PACKAGE_DIR)) }

    const contentSource: ContentSource = {
      read: (path) => {
        if (!CONTENT_PATH.test(path)) return null
        try {
          return readFileSync(join(CONTENT_DIR, path))
        } catch {
          return null
        }
      },
    }
    const store = new ProgressStore(settingsStoreDoor(ctx.api.settingsStore), () => new Date(), (userId, pair, parts) =>
      ctx.logger.warn(`progress of a learner has unreadable parts (${parts}); the rest is kept and the raw copy is preserved`, { meta: { userId, pair } }),
    )
    const maps = await loadHubIdMaps(contentSource)
    for (const failure of maps.failures) ctx.logger.warn(`the id map of ${failure.pair} cannot be used (${failure.message}); its progress is not moved`)
    for (const pair of maps.absent) ctx.logger.info(`${pair} has no id map: no progress to move`)
    await store.init()

    const packLog = { info: (message: string) => ctx.logger.info(message), warn: (message: string) => ctx.logger.warn(message) }
    const packs = await holdInstalledPacks(join(ctx.dataDir, DICTIONARY_DIR), packLog)
    this.packs = packs
    // Nothing is downloaded here: a download starts when a person asks for it from the dictionary screen.
    const downloads = createPackDownloads({ dir: join(ctx.dataDir, DICTIONARY_DIR), baseUrl: PACK_RELEASE_URL, log: packLog, ready: (head, target) => packs.state(head, target) === 'ready', install: packs.reload })
    this.downloads = downloads
    const dictionary = createDictionary({ content: contentSource, packs, falseFriends: falseFriendsOf, log: (message) => ctx.logger.warn(message) })

    await ctx.dataPlane?.serve({
      prefix: BACKEND_PREFIX,
      access: BACKEND_ACCESS,
      handler: languageRoutes({
        content: contentSource,
        store,
        extra: { run: (request) => this.runExtraLesson(request) },
        dictionary: { search: dictionary.search, word: dictionary.word, falseFriends: dictionary.falseFriends, sources: () => packs.sources(), pack: { status: downloads.status, ask: downloads.ask } },
        log: (message) => ctx.logger.error(message),
      }),
    })

    this.timer = setInterval(() => {
      void runReminderTick(
        store,
        {
          remind: makeReminderSink((payload) => emitAddonEvent(ctx.eventBus, LANGUAGE_PRACTICE_EVENTS.reminder, payload)).remind,
        },
        new Date(),
        (userId, error) => ctx.logger.warn('reminder not sent; will retry on the next tick', { meta: { userId, error: String(error) } }),
      )
    }, REMINDER_TICK_MS)

    ctx.logger.info('Language Practice addon initialized')
    return [{ capability: appSourceCapability, provider: apps }]
  }

  protected override async onShutdown(): Promise<void> {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
    await this.downloads?.stop()
    this.downloads = null
    this.packs?.close()
    this.packs = null
  }

  private async runExtraLesson(request: Parameters<typeof buildExtraLessonPrompt>[0]): Promise<ExtraLessonResult> {
    const { system, prompt } = buildExtraLessonPrompt(request)
    const result = await this.ctx.api.llm.generate.mutate({ consumer: 'language-practice', system, prompt, maxTokens: 1500 })
    if (!result.ok) {
      this.ctx.logger.warn('extra lesson not generated', { meta: { code: result.code } })
      return { ok: false, reason: extraLessonFailure(result.code) }
    }
    return parseExtraLesson(result.text, `x${Date.now().toString(36)}`)
  }
}

export default LanguagePracticeAddon
