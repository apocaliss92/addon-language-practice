import { buildLibPreset } from './tools/vite-lib.preset.ts'
import { ENTRY_SOURCES } from './src/entries.ts'

// The server bundle: one file per entry in `src/entries.ts`. Vite empties `dist/`, so the
// content modules (`npm run build:content` -> `dist/content/`) and the app bundle
// (`npm run build:app` -> `dist/rn-app/`) are separate steps that run AFTER it.
export default buildLibPreset({
  entries: ENTRY_SOURCES,
  externals: 'self-contained',
})
