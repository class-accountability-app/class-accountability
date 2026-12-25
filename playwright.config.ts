import { defineConfig } from '@playwright/test'
import { APP_URL } from './e2e/settings.mjs'

// Browser tests of the logged-in screens. Start them with
// scripts/test-e2e.sh, which starts the app and its throwaway database.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  // Every test makes its own class and people, so they can run side by side.
  fullyParallel: true,
  // Mostly waiting for pages, so one per core is fine.
  workers: '100%',
  forbidOnly: !!process.env.CI,
  // A test that only passes the second time is a problem to look at.
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: APP_URL,
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    // The app's own reduced-motion mode: no waiting for page transitions.
    contextOptions: { reducedMotion: 'reduce' },
    timezoneId: 'Asia/Tokyo',
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  // The two ways the app is really used most: a phone in Japanese, and a
  // computer in English. The language comes from the browser, as for students.
  projects: [
    { name: 'phone-ja', use: { locale: 'ja-JP', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop-en', use: { locale: 'en-US', viewport: { width: 1280, height: 900 } } },
  ],
})
