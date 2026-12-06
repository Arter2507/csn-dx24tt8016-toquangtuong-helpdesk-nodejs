import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import { baseURL, evidenceRoot } from './environment.mjs';

export default defineConfig({
  testDir: '.',
  testMatch: 'app.spec.mjs',
  workers: 1,
  timeout: 35_000,
  expect: { timeout: 8_000 },
  outputDir: join(evidenceRoot, 'ui_errors'),
  reporter: [
    ['list'],
    ['json', { outputFile: join(evidenceRoot, 'ui-results.json') }],
  ],
  use: {
    baseURL,
    channel: process.env.QA_BROWSER ?? 'msedge',
    viewport: { width: 1440, height: 900 },
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    screenshot: 'only-on-failure',
  },
});
