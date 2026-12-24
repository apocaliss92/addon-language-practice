import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const testKit = (file: string): string => fileURLToPath(new URL(`./src/rn-app/test-kit/${file}`, import.meta.url))

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts', 'src/**/*.spec.tsx', 'scripts/**/*.spec.ts'],
    // The viewer gives the app these two at run time; the specs that draw a component get stand-ins (`src/rn-app/test-kit`).
    alias: {
      'react-native': testKit('react-native.ts'),
      '@dominevo/viewer-kit': testKit('viewer-kit.ts'),
    },
  },
})
