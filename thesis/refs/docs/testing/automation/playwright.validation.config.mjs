import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import main from './playwright.config.mjs';
import { evidenceRoot } from './environment.mjs';

export default defineConfig({
  ...main,
  testMatch: 'validation.spec.mjs',
  outputDir: join(evidenceRoot, 'supplementary_errors'),
  reporter: [
    ['list'],
    ['json', { outputFile: join(evidenceRoot, 'validation-results.json') }],
  ],
});
