import { chromium } from '@playwright/test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { evidenceRoot } from './environment.mjs';

const folder = join(evidenceRoot, 'postman');
const browser = await chromium.launch({ channel: process.env.QA_BROWSER ?? 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(pathToFileURL(join(folder, 'postman_report.html')).href);
  await page.locator('tbody tr').first().waitFor();
  await page.screenshot({ path: join(folder, 'postman_status_overview.png'), fullPage: false });
} finally {
  await browser.close();
}
