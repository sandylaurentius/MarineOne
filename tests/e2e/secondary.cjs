// E2E: secondary flows – clean-start reset, SIM request → Order Hub, integration outage + retry,
// complaint round-trip, DEV offline queue + SOS → CC SOS desk, QR verification, demo guide navigation.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:4173/';
const JID = 'MO-2027-000128';
const OUT = path.join(__dirname, '..', '..', 'test-results', 'secondary');
fs.mkdirSync(OUT, { recursive: true });

let n = 0;
const errors = [];
const watch = (page, tag) => {
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag} console] ${m.text().slice(0, 400)}`));
  page.on('pageerror', (e) => errors.push(`[${tag} pageerror] ${e.message.slice(0, 400)}`));
};
const go = (page, hash) => page.goto(BASE + '?n=' + n++ + hash);
const nav = async (page, hash) => {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(400);
};
const as = async (page, app, uid, hash) => {
  await page.waitForTimeout(500);
  await page.evaluate(([a, u]) => localStorage.setItem('mo.session.' + a, u), [app, uid]);
  await go(page, hash);
};
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
async function dump(page, tag) {
  try {
    await shot(page, 'FAIL-' + tag);
    const btns = await page.locator('button:visible, a.btn:visible').allInnerTexts();
    console.log('  url:', page.url());
    console.log('  visible buttons:', JSON.stringify(btns.map((b) => b.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 70)));
  } catch (e) {
    console.log('  (dump failed)', e.message);
  }
}
let current = null;
async function step(name, page, fn) {
  current = name;
  const t0 = Date.now();
  process.stdout.write(name.padEnd(66, '.') + ' ');
  try {
    await fn();
    console.log(`OK (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    console.log('FAIL');
    console.log('  ' + e.message.split('\n').slice(0, 8).join('\n  '));
    await dump(page, name.replace(/[^a-z0-9]+/gi, '_').slice(0, 40));
    throw e;
  }
}
const queued = async (card) => {
  const txt = await card.innerText();
  const m = txt.match(/QUEUED\s*(\d+)/i);
  return m ? Number(m[1]) : NaN;
};

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const cc = await ctx.newPage();
  watch(cc, 'CC');
  let dev;
  const subject = 'E2E check – please confirm survey start time';

  try {
    await step('0. Fresh database', cc, async () => {
      await go(cc, '#/');
      await cc.getByText('Command Center').first().waitFor({ timeout: 60000 });
      await cc.evaluate(() => {
        localStorage.setItem('mo.session.cc', 'u-ops-01');
        localStorage.setItem('mo.session.sim', 'u-cus-nsl');
        localStorage.setItem('mo.session.dev', 'u-sv-budi');
      });
    });

    await step('1. Settings: Reset demo data → clean start (with confirmation)', cc, async () => {
      await go(cc, '#/cc/settings?tab=demo');
      await cc.getByRole('button', { name: /Reset demo data/ }).first().click();
      await cc.getByText('Clean start', { exact: true }).click();
      await cc.getByRole('button', { name: /Reset now/ }).click();
      await cc.getByText('Demo data reset').first().waitFor({ timeout: 20000 });
    });

    await step('2. SIM: request service (featured order) → Job ID assigned', cc, async () => {
      await as(cc, 'sim', 'u-cus-nsl', '#/sim/request');
      await cc.getByRole('button', { name: /Fill featured demo order/ }).click();
      await shot(cc, '02-sim-request');
      await cc.getByRole('button', { name: /Submit request/ }).click();
      await cc.waitForURL(new RegExp(`#/sim/jobs/${JID}`), { timeout: 15000 });
      await cc.getByText(JID).first().waitFor();
    });

    await step('3. CC Order Hub: the SIM order is there as New Order', cc, async () => {
      await as(cc, 'cc', 'u-ops-01', '#/cc/orders');
      const row = cc.locator('tr', { hasText: JID }).first();
      await row.waitFor();
      if (!/new order/i.test(await row.innerText())) throw new Error('Row is not New Order: ' + (await row.innerText()));
      await shot(cc, '03-cc-orders');
    });

    await step('4. Integrations: eProject outage queues the sync; restore → retried', cc, async () => {
      await go(cc, '#/cc/integrations');
      const card = cc.locator('.card').filter({ hasText: 'Project / order register' }).first();
      await card.getByRole('switch').click();
      await cc.waitForTimeout(300);
      const before = await queued(card);
      await nav(cc, `#/cc/orders/${JID}`);
      await cc.getByRole('button', { name: /Confirm order/ }).click();
      await cc.getByRole('button', { name: /Confirm & issue work order/ }).click();
      await cc.getByText(`Order ${JID} confirmed`).first().waitFor();
      await nav(cc, '#/cc/integrations');
      const card2 = cc.locator('.card').filter({ hasText: 'Project / order register' }).first();
      await card2.waitFor();
      const during = await queued(card2);
      if (!(during > (before || 0))) throw new Error(`eProject queued did not increase (before ${before}, during ${during})`);
      await shot(cc, '04-cc-outage');
      await card2.getByRole('switch').click();
      await cc.waitForTimeout(400);
      const after = await queued(card2);
      if (after !== 0) throw new Error(`Queue not flushed after restore (queued ${after})`);
      console.log(`\n     eProject queued: ${before} → ${during} → ${after}`);
    });

    await step('5. SIM: raise a complaint (category, job, SLA)', cc, async () => {
      await as(cc, 'sim', 'u-cus-nsl', '#/sim/complaints?new=1');
      const radios = cc.locator('[role="group"] input[type="radio"]');
      await radios.first().waitFor({ state: 'attached' });
      const count = await radios.count();
      if (count < 2) throw new Error('Category options missing');
      // click the second category card and check it stays selected (no nested-label re-selection)
      await cc.locator('[role="group"] label').nth(1).click();
      if (!(await radios.nth(1).isChecked())) throw new Error('Second category not selected after click');
      const jobSel = cc.getByLabel('Related job');
      const opts = await jobSel.locator('option').allTextContents();
      const jobOpt = opts.find((o) => o.includes(JID));
      if (jobOpt) await jobSel.selectOption({ label: jobOpt });
      await cc.getByLabel(/^Subject/).fill(subject);
      await cc.getByLabel(/^Description/).fill('Please confirm when the surveyor will start the container inspection for DEMU 123456-7.');
      await shot(cc, '05-sim-new-complaint');
      await cc.getByRole('button', { name: /Submit complaint/ }).click();
      await cc.waitForURL(/#\/sim\/complaints\/[^?]+$/, { timeout: 15000 });
      await cc.getByText(subject).first().waitFor();
    });

    await step('6. CC complaint desk: reply to the customer', cc, async () => {
      await as(cc, 'cc', 'u-ops-01', '#/cc/complaints');
      await cc.getByText(subject).first().click();
      await cc.getByPlaceholder('Reply to the customer…').fill('Surveyor Budi Santoso is dispatched; inspection starts 22:40 WIB.');
      await cc.getByRole('button', { name: /Send reply/ }).click();
      await cc.getByText(/Reply sent|first response/i).first().waitFor({ timeout: 10000 });
      await shot(cc, '06-cc-complaint-reply');
    });

    await step('7. SIM: customer sees the SUCOFINDO reply', cc, async () => {
      await as(cc, 'sim', 'u-cus-nsl', '#/sim/complaints');
      await cc.getByText(subject).first().click();
      await cc.getByText(/inspection starts 22:40 WIB/).first().waitFor();
    });

    const internalNote = 'Surveyor re-planned after shift change (E2E internal note).';
    await step('8. CC complaint desk: resolve with an internal note (no root-cause field)', cc, async () => {
      await as(cc, 'cc', 'u-ops-01', '#/cc/complaints');
      await cc.getByText(subject).first().click();
      await cc.getByRole('button', { name: /^Resolve$/ }).click();
      const dialog = cc.getByRole('dialog');
      await dialog.getByLabel(/Resolution note/).waitFor();
      if (await dialog.getByText(/root cause/i).count()) throw new Error('Root cause field is still in the resolve dialog');
      await dialog.getByLabel(/Resolution note/).fill(internalNote);
      await shot(cc, '08-cc-resolve-internal-note');
      await dialog.getByRole('button', { name: /Resolve ticket/ }).click();
      await cc.getByText('Internal resolution note').first().waitFor({ timeout: 10000 });
    });

    await step('9. SIM: ticket shows Resolved but not the internal note → accept & close', cc, async () => {
      await as(cc, 'sim', 'u-cus-nsl', '#/sim/complaints');
      await cc.getByText(subject).first().click();
      await cc.getByText(/marked this ticket as resolved/).first().waitFor();
      if ((await cc.locator('body').innerText()).includes('E2E internal note')) throw new Error('Internal resolution note is visible in SIM');
      await shot(cc, '09-sim-resolved-no-note');
      await cc.getByRole('button', { name: /Accept & close/ }).click();
      await cc.getByText(/Ticket closed/).first().waitFor({ timeout: 10000 });
    });

    dev = await ctx.newPage();
    watch(dev, 'DEV');
    await dev.setViewportSize({ width: 390, height: 844 });

    await step('10. DEV: offline mode → SOS queued first → back online → delivered', dev, async () => {
      await go(dev, '#/dev/sync');
      await dev.getByRole('switch', { name: /Offline mode/ }).click();
      await nav(dev, '#/dev/sos');
      const btn = dev.getByRole('button', { name: /Press and hold/ });
      await btn.scrollIntoViewIfNeeded();
      const box = await btn.boundingBox();
      await dev.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await dev.mouse.down();
      await dev.waitForTimeout(2400);
      await dev.mouse.up();
      await dev.getByText('SOS raised (demo)').first().waitFor();
      await shot(dev, '10-dev-sos-offline');
      await nav(dev, '#/dev/sync');
      await dev.getByText('EMERGENCY SOS').first().waitFor();
      await shot(dev, '10b-dev-sync-queue');
      await dev.getByRole('switch', { name: /Offline mode/ }).click();
      // queue empties (the device log keeps a 'sent' line for the SOS)
      await dev.waitForFunction(() => /upload queue \(0\)/i.test(document.body.innerText), null, { timeout: 20000 });
      await shot(dev, '10c-dev-sync-flushed');
    });

    await step('11. CC SOS desk: acknowledge and resolve (no external message)', cc, async () => {
      await as(cc, 'cc', 'u-ops-01', '#/cc/operations?tab=sos');
      await cc.getByText('Budi Santoso').first().waitFor();
      await shot(cc, '11-cc-sos');
      await cc.getByRole('button', { name: /^Acknowledge$/ }).first().click();
      await cc.getByText('SOS acknowledged').first().waitFor();
      await cc.getByRole('button', { name: /Resolve/ }).first().click();
      await cc.getByText('SOS resolved').first().waitFor();
    });

    await step('12. Verify page: demo certificate QR code resolves', cc, async () => {
      await go(cc, '#/verify');
      await cc.getByText('Try a demo certificate').first().waitFor();
      await cc.locator('button.font-mono').first().click();
      await cc.getByText(/genuine|valid/i).first().waitFor();
      await shot(cc, '12-verify');
    });

    await step('13. Verify page: invoice number resolves', cc, async () => {
      const inv = await cc.evaluate(async () => {
        const req = indexedDB.open('marine-one-demo');
        return await new Promise((res) => {
          req.onsuccess = () => res('opened');
          req.onerror = () => res('error');
        });
      });
      if (inv !== 'opened') throw new Error('IndexedDB not available');
      await go(cc, '#/verify/' + encodeURIComponent('INV/MO/2027/12/00101'));
      await cc.getByText(/Invoice is genuine|not found|No document/i).first().waitFor();
      const txt = await cc.locator('main, body').first().innerText();
      if (!/Invoice is genuine/.test(txt)) throw new Error('Invoice number did not verify');
    });

    await step('14. Demo guide: "Go" signs in the persona and opens the step', cc, async () => {
      await go(cc, '#/demo');
      const row = cc.locator('li', { hasText: 'Confirm the order' }).first();
      await row.waitFor();
      await row.getByRole('button', { name: /Go/ }).click();
      await cc.waitForURL(new RegExp(`#/cc/orders/${JID}`), { timeout: 10000 });
      await cc.getByText('Dimas Ardiansyah').first().waitFor();
      await shot(cc, '14-demo-go');
    });
  } catch (e) {
    console.log('\nE2E FAILED at:', current);
    process.exitCode = 1;
  } finally {
    console.log('\nConsole/page errors:', errors.length);
    if (errors.length) process.exitCode = 1;
    for (const e of errors.slice(0, 30)) console.log('  ' + e);
    await browser.close();
  }
})();
