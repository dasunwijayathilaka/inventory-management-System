/**
 * Interactive browser E2E: signs in through the UI and exercises the core
 * inventory workflows (create product, receive stock, verify history).
 * Usage: node scripts/e2e-ui.mjs <baseURL>
 * Exits non-zero if any check fails.
 */
import { chromium } from 'playwright';

const baseURL = process.argv[2];
if (!baseURL) {
  console.error('Usage: node scripts/e2e-ui.mjs <baseURL>');
  process.exit(2);
}

const report = { checks: [], consoleErrors: [], pageErrors: [], failedRequests: [], screenshot: null };
const failures = [];
const check = (name, ok, detail = '') => {
  report.checks.push({ name, ok, detail });
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
};

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) report.consoleErrors.push(m.text().slice(0, 200));
  });
  page.on('pageerror', (e) => report.pageErrors.push(String(e).slice(0, 200)));
  page.on('response', (r) => {
    // The deliberate oversell probe in step 5 is expected to return 409.
    if (r.status() >= 400 && !r.url().includes('/api/auth/me')) {
      const entry = `${r.status()} ${r.url().replace(baseURL, '')}`;
      if (entry !== '409 /api/movements') report.failedRequests.push(entry);
    }
  });

  // 1. login through the real UI
  await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded' });
  await page.fill('#email', 'admin@inventory.local');
  await page.fill('#password', 'LocalDemo!2026');
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 });
  check('UI login', true);

  // 2. create a product through the modal form
  const sku = `SKU-E2E-${Date.now().toString(36).toUpperCase()}`;
  await page.goto(`${baseURL}/items`, { waitUntil: 'networkidle' });
  await page.click('button:has-text("New product")');
  await page.waitForSelector('#sku');
  await page.fill('#sku', sku);
  await page.fill('#name', 'E2E Browser Widget');
  const categoryValue = await page.$eval('#category', (el) => el.options[1]?.value ?? '');
  check('category options loaded from API', Boolean(categoryValue), categoryValue);
  await page.selectOption('#category', categoryValue);
  await page.fill('#unit', 'unit');
  await page.fill('#reorder', '4');
  await page.fill('#cost', '3.5');
  await page.fill('#location', 'E2E-BAY');
  await page.click('button:has-text("Create product")');
  await page.waitForSelector('.modal', { state: 'detached', timeout: 10000 });
  await page.waitForSelector(`text=${sku}`, { timeout: 10000 });
  check('product created and visible in the list', true, sku);

  // 3. receive stock through the movement modal on the item's detail page
  const row = page.locator('tr', { hasText: sku }).first();
  await row.locator('a.btn-link').click();
  await page.waitForURL(/\/items\//, { timeout: 10000 });
  const before = Number(((await page.textContent('.stat-card .stat-value')) ?? '').match(/\d+/)?.[0] ?? 0);
  await page.click('button:has-text("Record movement")');
  await page.waitForSelector('#mov-qty');
  await page.fill('#mov-qty', '12');
  await page.fill('#mov-note', 'received via browser E2E');
  await page.click('.modal button[type="submit"]');
  await page.waitForSelector('.alert-success', { timeout: 10000 });
  const successText = await page.textContent('.alert-success');
  const reported = Number((successText ?? '').match(/now has (\d+) on hand/i)?.[1] ?? -1);
  check('receive stock recorded with success feedback', reported === before + 12, `before=${before} reported=${reported}`);
  await page.screenshot({ path: 'docs/screenshots/admin/e2e-receive-success.png', fullPage: true });
  report.screenshot = 'docs/screenshots/admin/e2e-receive-success.png';

  // 4. history shows the movement and quantity updated
  await page.keyboard.press('Escape');
  await page.waitForSelector('.modal', { state: 'detached' });
  const onHand = await page.textContent('.stat-card .stat-value');
  const shown = Number((onHand ?? '').match(/\d+/)?.[0] ?? -1);
  check('detail page shows updated quantity', shown === before + 12, `expected=${before + 12} shown=${shown}`);
  const historyRow = await page.textContent('table.data tbody tr:first-child');
  check('movement appears in item history', /received via browser E2E/.test(historyRow ?? ''), (historyRow ?? '').trim().slice(0, 120));

  // 5. blocked action: issue more than stock (server-side rule surfaces in UI)
  await page.click('button:has-text("Record movement")');
  await page.waitForSelector('#mov-type');
  await page.selectOption('#mov-type', 'issue');
  await page.fill('#mov-qty', '999');
  await page.click('.modal button[type="submit"]');
  await page.waitForSelector('.alert-error', { timeout: 10000 });
  const errText = await page.textContent('.alert-error');
  check('overselling is rejected and surfaced in the UI', /Insufficient stock/.test(errText ?? ''), (errText ?? '').trim().slice(0, 120));
  await page.screenshot({ path: 'docs/screenshots/admin/e2e-oversell-blocked.png', fullPage: true });

  // 6. movements audit page lists the new records
  await page.keyboard.press('Escape');
  await page.goto(`${baseURL}/movements`, { waitUntil: 'networkidle' });
  const auditRow = await page.textContent('table.data tbody tr:first-child');
  check('audit trail lists the newest movement first', /E2E Browser Widget/.test(auditRow ?? ''), (auditRow ?? '').trim().slice(0, 120));
} catch (error) {
  failures.push(`unhandled: ${String(error).slice(0, 300)}`);
} finally {
  await browser.close();
}

report.ok = failures.length === 0 && report.consoleErrors.length === 0 && report.pageErrors.length === 0;
report.failures = failures;
console.log(JSON.stringify(report, null, 2));
process.exit(report.ok ? 0 : 1);
