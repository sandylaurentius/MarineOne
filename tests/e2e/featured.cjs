// E2E: featured demo MO-2027-000128 (container condition survey) across CC, DEV (phone) and SIM.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:4173/';
const JID = 'MO-2027-000128';
const OUT = path.join(__dirname, '..', '..', 'test-results', 'featured');
fs.mkdirSync(OUT, { recursive: true });

let n = 0;
const errors = [];
const watch = (page, tag) => {
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${tag} console] ${m.text().slice(0, 400)}`);
  });
  page.on('pageerror', (e) => errors.push(`[${tag} pageerror] ${e.message.slice(0, 400)}`));
};
const go = async (page, hash) => {
  await page.goto(BASE + '?n=' + n++ + hash);
};
const nav = async (page, hash) => {
  await page.evaluate((h) => {
    location.hash = h;
  }, hash);
  await page.waitForTimeout(400);
};
const as = async (page, app, uid, hash) => {
  await page.waitForTimeout(500); // let the async persistence chain finish before reloading
  await page.evaluate(([a, u]) => localStorage.setItem('mo.session.' + a, u), [app, uid]);
  await go(page, hash);
};
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function dump(page, tag) {
  try {
    await shot(page, 'FAIL-' + tag);
    const btns = await page.locator('button:visible, a.btn:visible').allInnerTexts();
    console.log('  url:', page.url());
    console.log('  visible buttons:', JSON.stringify(btns.map((b) => b.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60)));
    const toasts = await page.locator('[role="status"], [role="alert"]').allInnerTexts();
    if (toasts.length) console.log('  toasts/alerts:', JSON.stringify(toasts.map((t) => t.replace(/\s+/g, ' ').slice(0, 200))));
  } catch (e) {
    console.log('  (dump failed)', e.message);
  }
}

let current = null;
let invoiceHash = '';
async function step(name, page, fn) {
  current = name;
  const t0 = Date.now();
  process.stdout.write(name.padEnd(64, '.') + ' ');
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

async function captureSample(page) {
  // Capture panel: "Sample photo" → "Save evidence"
  await page.getByRole('button', { name: /Sample photo/ }).last().click();
  const save = page.getByRole('button', { name: /Save evidence/ }).last();
  await save.waitFor({ state: 'visible' });
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].filter((x) => /Save evidence/.test(x.textContent || ''));
    return b.length && !b[b.length - 1].disabled;
  }, null, { timeout: 15000 });
  await save.click();
  await save.waitFor({ state: 'detached', timeout: 20000 }).catch(() => {});
}

async function expectDownload(page, trigger, label) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), trigger()]);
  const file = path.join(OUT, dl.suggestedFilename());
  await dl.saveAs(file);
  const buf = fs.readFileSync(file);
  if (buf.slice(0, 4).toString() !== '%PDF') throw new Error(`${label}: not a PDF (${file})`);
  if (buf.length < 5000) throw new Error(`${label}: PDF suspiciously small (${buf.length} bytes)`);
  return { file, size: buf.length, buf };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const cc = await ctx.newPage();
  watch(cc, 'CC');
  let dev;

  try {
    await step('0. Fresh demo database loads', cc, async () => {
      await go(cc, '#/');
      await cc.getByText('Command Center').first().waitFor({ timeout: 60000 });
      await cc.evaluate(() => {
        localStorage.setItem('mo.session.cc', 'u-ops-01');
        localStorage.setItem('mo.session.sim', 'u-cus-nsl');
        localStorage.setItem('mo.session.dev', 'u-sv-budi');
      });
    });

    await step('1. SIM: featured order is visible to the customer as New Order', cc, async () => {
      await go(cc, `#/sim/jobs/${JID}`);
      await cc.getByText(JID).first().waitFor();
      await cc.getByText('New order', { exact: false }).first().waitFor();
    });

    await step('2. CC Order Hub: open order, confirm → work order issued', cc, async () => {
      await go(cc, `#/cc/orders/${JID}`);
      await cc.getByRole('button', { name: /Confirm order/ }).click();
      await cc.getByRole('button', { name: /Confirm & issue work order/ }).click();
      await cc.getByText(`Order ${JID} confirmed`).first().waitFor();
      await shot(cc, '02-cc-order-confirmed');
    });

    await step('3. CC Dispatch: assign Budi Santoso within SLA', cc, async () => {
      await nav(cc, `#/cc/dispatch?job=${JID}`);
      await cc.getByText(`${JID} · `).first().waitFor();
      const row = cc.locator('label', { hasText: 'Budi Santoso' }).first();
      await row.waitFor();
      await row.click();
      await shot(cc, '03-cc-dispatch');
      await cc.getByRole('button', { name: /^Assign surveyor$/ }).click();
      await cc.getByText(`${JID} assigned to Budi Santoso`).first().waitFor();
    });

    dev = await ctx.newPage();
    watch(dev, 'DEV');
    await dev.setViewportSize({ width: 390, height: 844 });

    await step('4. DEV (phone): assignment appears on Budi\'s home screen', dev, async () => {
      await go(dev, '#/dev');
      await dev.getByText(JID).first().waitFor({ timeout: 30000 });
      await shot(dev, '04-dev-home');
    });

    await step('5. DEV: read E-Instruction and accept the work order', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}`);
      await dev.getByRole('button', { name: /Accept work order/ }).click();
      await dev.getByRole('button', { name: /Start survey – safety checklist/ }).waitFor();
      await shot(dev, '05-dev-accepted');
    });

    await step('6. DEV: start is blocked until checklist + check-in are done', dev, async () => {
      await dev.getByRole('button', { name: /Start survey – safety checklist/ }).click();
      const start = dev.getByRole('button', { name: /^Start survey$/ });
      await start.waitFor();
      if (await start.isEnabled()) throw new Error('Start survey should be blocked before the checklist');
      for (let i = 0; i < 20; i++) {
        const b = dev.getByRole('button', { name: 'Confirm all in group' });
        if ((await b.count()) === 0) break;
        await b.first().click();
        await dev.waitForTimeout(150);
      }
      const sw = dev.getByRole('switch', { name: /Use simulated position/ });
      if ((await sw.getAttribute('aria-checked')) !== 'true') await sw.click();
      await dev.getByRole('button', { name: /Check in at job site/ }).click();
      await dev.getByRole('button', { name: /Check in again/ }).waitFor({ timeout: 15000 });
      await shot(dev, '06-dev-safety');
      await dev.waitForFunction(() => {
        const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === 'Start survey');
        return b && !b.disabled;
      }, null, { timeout: 10000 });
      await start.click();
      await dev.waitForTimeout(800);
    });

    await step('7. DEV: Digital EIR – container, seal, damage on diagram + photo', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/eir`);
      await dev.getByText('Container diagram').first().waitFor();
      // Header fields (stacked below the diagram on a phone)
      const cno = dev.getByLabel('Container number');
      if ((await cno.count()) && !(await cno.inputValue())) await cno.fill('DEMU 123456-7');
      const seal = dev.getByLabel('Seal number');
      if ((await seal.count()) && !(await seal.inputValue())) await seal.fill('NSL 778812');
      // Tap the left side wall
      const label = dev.locator('svg[aria-label^="Container diagram"] text', { hasText: 'Left side' }).first();
      await label.scrollIntoViewIfNeeded();
      const box = await label.boundingBox();
      if (!box) throw new Error('Left side panel not found');
      await dev.mouse.click(box.x + box.width + 30, box.y + box.height + 12);
      await dev.getByText(/Damage 1 added/).first().waitFor();
      // Editor modal (phone) → Add photo → sample → save
      await dev.getByRole('button', { name: /Add photo/ }).click();
      await captureSample(dev);
      await dev.waitForTimeout(500);
      await shot(dev, '07-dev-damage-editor');
      await dev.locator('button[aria-label="Close"]:visible').last().click();
      await dev.waitForTimeout(300);
      await shot(dev, '07b-dev-eir');
    });

    await step('8. DEV: capture remaining mandatory evidence', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/evidence`);
      for (let i = 0; i < 6; i++) {
        const open = dev.locator('li', { has: dev.locator('span', { hasText: /^!$/ }) }).filter({ has: dev.getByRole('button', { name: 'Add' }) });
        if ((await open.count()) === 0) break;
        await open.first().getByRole('button', { name: 'Add' }).click();
        await captureSample(dev);
        await dev.waitForTimeout(400);
      }
      const left = await dev.locator('li', { has: dev.locator('span', { hasText: /^!$/ }) }).count();
      if (left) throw new Error(`${left} evidence categories still open`);
      await shot(dev, '08-dev-evidence');
    });

    await step('9. DEV: submit with validation and declaration', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/submit`);
      await dev.getByRole('button', { name: /Draft from recorded data/ }).click();
      const decl = dev.locator('input[type="checkbox"]').last();
      await decl.waitFor();
      if (await decl.isDisabled()) {
        await shot(dev, '09-dev-submit-blocked');
        throw new Error('Declaration still disabled – some items open');
      }
      await decl.check();
      await shot(dev, '09-dev-submit');
      await dev.getByRole('button', { name: /Submit to QA\/QC/ }).click();
      await dev.getByRole('button', { name: /^Submit$/ }).click();
      await dev.getByText('Report submitted').first().waitFor();
    });

    await step('10. CC QA: evidence gate passes after DEV sync; approve', cc, async () => {
      await as(cc, 'cc', 'u-qa-01', `#/cc/qa/${JID}`);
      const approve = cc.locator('button.btn-teal', { hasText: 'Approve & issue e-Certificate' });
      await approve.waitFor({ timeout: 90000 });
      await shot(cc, '10-cc-qa-ready');
      await approve.click();
      await cc.getByRole('button', { name: /Approve & issue e-Certificate/ }).last().click();
      await cc.getByText(/e-Certificate .* issued/).first().waitFor();
    });

    await step('11. SIM: customer sees Certificate Issued and downloads it', cc, async () => {
      await as(cc, 'sim', 'u-cus-nsl', `#/sim/jobs/${JID}`);
      await cc.getByText('Certificate Issued').first().waitFor();
      await shot(cc, '11-sim-certified');
      const certRow = cc.locator('li, tr, div.flex', { hasText: /Certificate of Container Condition/ }).filter({ has: cc.getByRole('button', { name: /^PDF$/ }) }).last();
      await certRow.waitFor({ timeout: 15000 });
      const r = await expectDownload(cc, () => certRow.getByRole('button', { name: /^PDF$/ }).click(), 'certificate');
      if (!/cert/i.test(path.basename(r.file))) throw new Error('Downloaded file is not the certificate: ' + r.file);
      console.log(`\n     downloaded ${path.basename(r.file)} (${(r.size / 1024).toFixed(0)} KB)`);
    });

    await step('12. CC Ops: close job → invoice generated automatically', cc, async () => {
      await as(cc, 'cc', 'u-ops-01', `#/cc/orders/${JID}`);
      await cc.getByRole('button', { name: /Close job & issue invoice/ }).click();
      await cc.getByRole('button', { name: /Close job & generate invoice/ }).click();
      await cc.waitForURL(/#\/cc\/billing\//, { timeout: 15000 });
      await cc.getByText(/INV\/MO\/2027\//).first().waitFor();
      await shot(cc, '12-cc-closed-invoice');
      invoiceHash = new URL(cc.url()).hash;
    });

    await step('13. CC Finance: invoice detail and PDF', cc, async () => {
      await as(cc, 'cc', 'u-fin-01', invoiceHash);
      await cc.getByText(/INV\/MO\/2027\//).first().waitFor();
      await shot(cc, '13-cc-invoice');
      const pdfBtn = cc.getByRole('button', { name: /Invoice PDF/ }).first();
      if (await pdfBtn.count()) {
        const r = await expectDownload(cc, () => pdfBtn.click(), 'invoice (CC)');
        console.log(`\n     downloaded ${path.basename(r.file)} (${(r.size / 1024).toFixed(0)} KB)`);
      }
    });

    await step('14. SIM: customer downloads the invoice PDF', cc, async () => {
      await as(cc, 'sim', 'u-cus-nsl', '#/sim/documents?tab=invoices');
      const row = cc.locator('tr', { hasText: JID }).first();
      await row.waitFor({ timeout: 15000 });
      await shot(cc, '14-sim-invoices');
      const r = await expectDownload(cc, () => row.getByRole('button', { name: /PDF/ }).click(), 'invoice (SIM)');
      console.log(`\n     downloaded ${path.basename(r.file)} (${(r.size / 1024).toFixed(0)} KB)`);
    });

    await step('15. SIM timeline shows Invoice Issued as complete', cc, async () => {
      await go(cc, `#/sim/jobs/${JID}`);
      await cc.getByText('Invoice Issued').first().waitFor();
      await cc.getByText('100%').first().waitFor({ timeout: 10000 });
      await shot(cc, '15-sim-final');
    });

    await step('16. CC QA: approval blocked on MO-2027-000117 (missing evidence)', cc, async () => {
      await as(cc, 'cc', 'u-qa-01', '#/cc/qa/MO-2027-000117');
      await cc.getByText(/Approval blocked/).first().waitFor();
      const b = cc.locator('button', { hasText: 'Approve & issue e-Certificate' }).first();
      if ((await b.getAttribute('class')).includes('btn-teal')) throw new Error('Approve should be blocked');
      await b.click();
      await cc.locator('text=/mandatory|incomplete|blocked/i').nth(1).waitFor();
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
