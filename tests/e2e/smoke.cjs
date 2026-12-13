// Smoke test: every route of the three apps renders for its persona without redirects, error screens or console errors.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:4173/';
const OUT = path.join(__dirname, '..', '..', 'test-results', 'smoke');
fs.mkdirSync(OUT, { recursive: true });
const routes = [
  ['cc', 'u-exec-01', '#/cc/dashboard'], ['cc', 'u-exec-01', '#/cc/map'], ['cc', 'u-ops-01', '#/cc/orders'],
  ['cc', 'u-ops-01', '#/cc/orders/new'], ['cc', 'u-ops-01', '#/cc/orders/MO-2027-000128'], ['cc', 'u-ops-01', '#/cc/vessels'],
  ['cc', 'u-ops-01', '#/cc/vessels/v-bpride'], ['cc', 'u-ops-01', '#/cc/dispatch'], ['cc', 'u-ops-01', '#/cc/operations'],
  ['cc', 'u-ops-01', '#/cc/operations?tab=sos'], ['cc', 'u-ops-01', '#/cc/operations?tab=export'], ['cc', 'u-ops-03', '#/cc/operations?tab=export&roi=ROI-MO-2027-000112'], ['cc', 'u-ops-03', '#/cc/operations?tab=export&roi=ROI-MO-2027-000093'], ['cc', 'u-ops-01', '#/cc/operations?tab=devices'],
  ['cc', 'u-ops-01', '#/cc/operations/MO-2027-000126'], ['cc', 'u-lab-01', '#/cc/lab'], ['cc', 'u-qa-01', '#/cc/qa'],
  ['cc', 'u-qa-01', '#/cc/qa/MO-2027-000117'], ['cc', 'u-fin-01', '#/cc/billing'], ['cc', 'u-exec-01', '#/cc/excellence'],
  ['cc', 'u-ops-01', '#/cc/complaints'], ['cc', 'u-ops-01', '#/cc/integrations'], ['cc', 'u-ops-01', '#/cc/settings'],
  ['cc', 'u-ops-01', '#/cc/settings?tab=equipment'], ['cc', 'u-ops-01', '#/cc/settings?tab=surveyors'], ['cc', 'u-ops-01', '#/cc/settings?tab=customers'], ['cc', 'u-ops-01', '#/cc/settings?tab=demo'],
  ['sim', 'u-cus-nsl', '#/sim'], ['sim', 'u-cus-nsl', '#/sim/request'], ['sim', 'u-cus-nsl', '#/sim/jobs'], ['sim', 'u-cus-nsl', '#/sim/jobs/MO-2027-000128'],
  ['sim', 'u-cus-nsl', '#/sim/documents'], ['sim', 'u-cus-nsl', '#/sim/documents?tab=invoices'], ['sim', 'u-cus-nsl', '#/sim/complaints'], ['sim', 'u-cus-nsl', '#/sim/complaints?new=1'],
  ['dev', 'u-sv-agus', '#/dev'], ['dev', 'u-sv-agus', '#/dev/jobs'], ['dev', 'u-sv-agus', '#/dev/jobs/MO-2027-000126'], ['dev', 'u-sv-agus', '#/dev/jobs/MO-2027-000126/draft'],
  ['dev', 'u-sv-agus', '#/dev/jobs/MO-2027-000126/evidence'], ['dev', 'u-sv-agus', '#/dev/jobs/MO-2027-000126/submit'], ['dev', 'u-sv-agus', '#/dev/jobs/MO-2027-000126/form/COAL'],
  ['dev', 'u-sv-agus', '#/dev/calculator'], ['dev', 'u-sv-agus', '#/dev/history'], ['dev', 'u-sv-agus', '#/dev/sync'], ['dev', 'u-sv-agus', '#/dev/sos'], ['dev', 'u-sv-agus', '#/dev/capture'],
  [null, null, '#/'], [null, null, '#/login?app=cc'], [null, null, '#/verify'], [null, null, '#/demo'],
];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console] ${page.url()} :: ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${page.url()} :: ${e.message.slice(0, 300)}`));
  await page.goto(BASE);
  await page.waitForSelector('text=Command Center', { timeout: 60000 });
  let i = 0;
  for (const [app, uid, hash] of routes) {
    if (app) await page.evaluate(([a, u]) => localStorage.setItem(`mo.session.${a}`, u), [app, uid]);
    // A query change forces a full document load so the session store re-reads localStorage.
    await page.goto(BASE + '?n=' + (i++) + hash);
    await page.waitForTimeout(app === 'dev' ? 1500 : 900);
    const broken = await page.locator('text=This screen could not be displayed').count();
    const finalHash = new URL(page.url()).hash;
    const wantPath = hash.split('?')[0];
    const redirected = app && !finalHash.startsWith(wantPath);
    if (redirected) errors.push(`[redirect] ${hash} -> ${finalHash}`);
    const name = hash.replace(/[#/?=&]+/g, '_').replace(/^_|_$/g, '') || 'entry';
    await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false });
    if (broken) errors.push(`[boundary] ${hash} :: ${await page.locator('.text-ink-muted').first().textContent()}`);
    console.log((broken ? 'BROKEN ' : redirected ? 'REDIR  ' : 'ok     ') + hash + (redirected ? '  -> ' + finalHash : ''));
  }
  console.log('\nERRORS:', errors.length);
  for (const e of errors) console.log(e);
  if (errors.length) process.exitCode = 1;
  await b.close();
})();
