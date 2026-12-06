import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import release from './playwright.release.config.mjs';
import { evidenceRoot } from './environment.mjs';

export default defineConfig({
  ...release,
  testMatch: 'membership.spec.mjs',
  timeout: 90000,
  outputDir: join(evidenceRoot, 'membership', 'errors'),
  reporter: [['list'], ['json', { outputFile: join(evidenceRoot, 'membership', 'results.json') }]],
});
