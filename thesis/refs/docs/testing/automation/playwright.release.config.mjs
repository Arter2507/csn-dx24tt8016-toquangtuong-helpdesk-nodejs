import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import main from './playwright.config.mjs';
import { evidenceRoot } from './environment.mjs';

export default defineConfig({
  ...main,
  testMatch: 'release.spec.mjs',
  timeout: 65000,
  outputDir: join(evidenceRoot, 'retest', 'errors'),
  reporter: [['list'], ['json', { outputFile: join(evidenceRoot, 'retest', 'results.json') }]],
});
