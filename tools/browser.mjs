import { chromium } from 'playwright-core';

export async function openBrowser() {
  const executablePath = process.env.BROWSER_BIN;
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: process.env.BROWSER_CHANNEL || 'chrome' }),
    headless: true,
    args: ['--enable-gpu', '--no-first-run'],
  });
}
export const origin = process.env.COVE_URL || 'http://127.0.0.1:4287';
export function observe(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('GPUValidationError') || m.text().includes('WGSL compilation'))
      errors.push(m.text().slice(0, 1300));
  });
  return errors;
}
export async function openScene(page, params = '') {
  await page.goto(origin + '/' + params);
  await page.waitForFunction(
    () =>
      (window.cove?.state.frame >= 8 && document.querySelector('#load').hidden) ||
      document.querySelector('#watch')?.hidden === false,
    null,
    { timeout: 75000 }
  );
  if (!(await page.evaluate(() => !!window.cove))) throw Error(await page.locator('#status').innerText());
}
