// E2E: second demo – MO-2027-000126 coal sampling + draft survey (DEV tablet 1024×768) → SIMLAB request & progress → COA from SIMLAB → QA.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE = process.env.BASE || 'http://localhost:4173/';
const JID = 'MO-2027-000126';
const OUT = path.join(__dirname, '..', '..', 'test-results', 'draft-survey');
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
async function captureSample(page) {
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
  if (buf.slice(0, 4).toString() !== '%PDF') throw new Error(`${label}: not a PDF`);
  return { file, size: buf.length };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
  const cc = await ctx.newPage();
  watch(cc, 'CC');
  const dev = await ctx.newPage();
  watch(dev, 'DEV');
  await dev.setViewportSize({ width: 1024, height: 768 });

  try {
    await step('0. Fresh database; sign in Agus (DEV), lab, QA', cc, async () => {
      await go(cc, '#/');
      await cc.getByText('Command Center').first().waitFor({ timeout: 60000 });
      await cc.evaluate(() => {
        localStorage.setItem('mo.session.cc', 'u-lab-01');
        localStorage.setItem('mo.session.dev', 'u-sv-agus');
      });
    });

    await step('1. DEV tablet: open the job – initial & intermediate recorded', dev, async () => {
      await go(dev, `#/dev/jobs/${JID}`);
      await dev.getByText('MV Borneo Pride').first().waitFor({ timeout: 30000 });
      await shot(dev, '01-dev-job');
    });

    await step('2. DEV: add the final stage (deductibles copied)', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/draft`);
      await dev.locator('button.border-dashed', { hasText: 'Final' }).click();
      await dev.getByText('Final stage added').first().waitFor();
      await dev.getByPlaceholder('1.0185').fill('1.0185');
    });

    await step('3. DEV: read drafts with the simulated AI, apply & verify', dev, async () => {
      await dev.getByRole('button', { name: /Read from photo/ }).click();
      await dev.getByRole('button', { name: /Sample image/ }).click();
      await dev.getByRole('button', { name: /^Analyse$/ }).click();
      await dev.getByRole('button', { name: /Apply & verify manually/ }).click({ timeout: 15000 });
      await dev.getByText('AI-assisted (simulated)').first().waitFor();
      await dev.waitForTimeout(600);
      await shot(dev, '03-dev-draft-final');
      const body = await dev.locator('main').innerText();
      if (!/Net cargo|net cargo|Cargo quantity|cargo/i.test(body)) throw new Error('No cargo calculation shown');
    });

    await step('4. DEV: complete the coal sampling form', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/form/COAL`);
      await dev.getByText(/Sampling method/).first().waitFor();
      const selects = dev.locator('main select');
      for (let i = 0; i < (await selects.count()); i++) {
        const s = selects.nth(i);
        if ((await s.isEnabled()) && !(await s.inputValue())) {
          const opts = await s.locator('option').allTextContents();
          const pick = opts.find((o) => o && o !== 'Select…');
          if (pick) await s.selectOption({ label: pick });
        }
      }
      const inputs = dev.locator('main input:not([type=checkbox]):not([type=datetime-local]):not([type=file])');
      for (let i = 0; i < (await inputs.count()); i++) {
        const el = inputs.nth(i);
        if (!(await el.isVisible()) || !(await el.isEnabled()) || (await el.inputValue())) continue;
        const mode = await el.getAttribute('inputmode');
        await el.fill(mode === 'decimal' || mode === 'numeric' ? '42' : 'SCI-BJM 448121–448124');
      }
      await dev.waitForTimeout(400);
      await shot(dev, '04-dev-coal-form');
    });

    await step('5. DEV: capture remaining mandatory evidence', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/evidence`);
      for (let i = 0; i < 12; i++) {
        const open = dev.locator('li', { has: dev.locator('span', { hasText: /^!$/ }) }).filter({ has: dev.getByRole('button', { name: 'Add' }) });
        if ((await open.count()) === 0) break;
        await open.first().getByRole('button', { name: 'Add' }).click();
        await captureSample(dev);
        await dev.waitForTimeout(300);
      }
      const left = await dev.locator('li', { has: dev.locator('span', { hasText: /^!$/ }) }).count();
      if (left) throw new Error(`${left} evidence categories still open`);
      await shot(dev, '05-dev-evidence');
    });

    await step('6. DEV: submit → sample registered in SIMLAB (simulated)', dev, async () => {
      await nav(dev, `#/dev/jobs/${JID}/submit`);
      await dev.getByRole('button', { name: /Draft from recorded data/ }).click();
      const decl = dev.locator('input[type="checkbox"]').last();
      if (await decl.isDisabled()) {
        await shot(dev, '06-dev-submit-blocked');
        const open = await dev.locator('main').innerText();
        throw new Error('Declaration disabled – open items:\n' + open.slice(0, 1200));
      }
      await decl.check();
      await shot(dev, '06-dev-submit');
      await dev.getByRole('button', { name: /Submit to QA\/QC/ }).click();
      await dev.getByRole('button', { name: /^Submit$/ }).click();
      await dev.getByText('Report submitted').first().waitFor();
    });

    await step('7. CC Lab: sample registered to the SIMLAB request; no result entry in Marine One', cc, async () => {
      await go(cc, `#/cc/lab?job=${JID}`);
      // the detail must be this job's sample (it arrives through DEV sync)
      await cc.locator('section.card a', { hasText: JID }).first().waitFor({ timeout: 60000 });
      const sim = cc.getByRole('button', { name: /Simulate SIMLAB update: Received by lab/ });
      await sim.waitFor({ timeout: 10000 });
      await cc.getByText(/SL-REQ\/BJM\//).first().waitFor();
      if (await cc.locator('main input[type="number"], main input[inputmode="decimal"]').count()) throw new Error('Result inputs are still shown on the Lab page');
      const sent = cc.locator('li', { hasText: 'sample.registered' }).first();
      await sent.waitFor();
      await shot(cc, '07-cc-lab-simlab');
    });

    await step('8. SIMLAB updates (demo control) → COA received → job in QA/QC', cc, async () => {
      for (const next of ['Received by lab', 'Sample preparation', 'Analysis', 'Verification', 'COA issued']) {
        if (!(await cc.locator('section.card a', { hasText: JID }).count())) throw new Error('Lab page no longer shows ' + JID);
        const sim = cc.getByRole('button', { name: new RegExp(`Simulate SIMLAB update: ${next}`) });
        await sim.waitFor({ timeout: 10000 });
        await sim.click();
        await cc.waitForTimeout(250);
      }
      await cc.getByText('COA received from SIMLAB').first().waitFor();
      if (await cc.getByRole('button', { name: /Simulate SIMLAB update/ }).count()) throw new Error('Simulator still offered after the COA');
      await cc.getByText(/Analyst .* verified by .* \(in SIMLAB\)/).first().waitFor();
      const r = await expectDownload(cc, () => cc.getByRole('button', { name: /COA PDF/ }).click(), 'COA');
      console.log(`\n     downloaded ${path.basename(r.file)} (${(r.size / 1024).toFixed(0)} KB)`);
      await shot(cc, '08-cc-lab-coa');
    });

    await step('9. CC QA: quantity + quality approved → e-Certificate', cc, async () => {
      await as(cc, 'cc', 'u-qa-01', `#/cc/qa/${JID}`);
      const approve = cc.locator('button.btn-teal', { hasText: 'Approve & issue e-Certificate' });
      await approve.waitFor({ timeout: 30000 });
      const pkg = cc.locator('.card').filter({ hasText: 'Customer document package' }).first();
      await pkg.getByText('Certificate of Analysis').waitFor();
      if (!/Received from SIMLAB/.test(await pkg.innerText())) throw new Error('COA not shown as received in the document package');
      await shot(cc, '09-cc-qa');
      await approve.click();
      await cc.getByRole('button', { name: /Approve & issue e-Certificate/ }).last().click();
      await cc.getByText(/e-Certificate .* issued/).first().waitFor();
    });

    await step('10. Draft survey report PDF (quantity + quality, one Job ID)', cc, async () => {
      await as(cc, 'cc', 'u-ops-01', `#/cc/orders/${JID}`);
      await cc.getByRole('tab', { name: /Documents/ }).or(cc.getByRole('button', { name: /^Documents/ })).first().click();
      const row = cc.locator('div', { hasText: /Draft Survey/i }).filter({ has: cc.getByRole('button', { name: /^PDF$/ }) }).last();
      await row.waitFor({ timeout: 10000 });
      const r = await expectDownload(cc, () => row.getByRole('button', { name: /^PDF$/ }).click(), 'draft survey report');
      console.log(`\n     downloaded ${path.basename(r.file)} (${(r.size / 1024).toFixed(0)} KB)`);
      await shot(cc, '10-cc-docs');
    });

    await step('11. LS submitted; ROI printed, wet signatures + scan recorded', cc, async () => {
      await as(cc, 'cc', 'u-ops-03', '#/cc/operations?tab=export');
      const row = cc.locator('tr', { hasText: JID }).first();
      await row.waitFor({ timeout: 10000 });
      if (!/submitted/i.test(await row.innerText())) throw new Error('LS not submitted');
      await row.getByRole('button', { name: 'Print for signing' }).click();
      const dlg = cc.getByRole('dialog');
      await dlg.getByText('Wet-ink signatures – not electronically signed (no TTE)').waitFor();
      await shot(cc, '11a-cc-roi-ready');
      const r = await expectDownload(cc, () => dlg.getByRole('button', { name: /Print for signing/ }).click(), 'ROI');
      console.log(`\n     downloaded ${path.basename(r.file)} (${(r.size / 1024).toFixed(0)} KB)`);
      await dlg.getByText(/Printed for signing/).waitFor();
      const confirm = dlg.getByRole('button', { name: /Confirm wet-signed copy/ });
      const boxes = dlg.locator('input[type="checkbox"]');
      const n = await boxes.count();
      if (n !== 4) throw new Error(`expected 4 signing parties, found ${n}`);
      for (let i = 0; i < n; i++) await boxes.nth(i).check();
      if (await confirm.isEnabled()) throw new Error('Confirm is enabled before the scan is uploaded');
      // A "scan" of the printed form: the ROI page rendered to PNG (falls back to a 1×1 PNG without poppler).
      let png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
      try {
        execFileSync('pdftoppm', ['-png', '-r', '30', '-singlefile', r.file, path.join(OUT, 'roi-scan')]);
        png = fs.readFileSync(path.join(OUT, 'roi-scan.png'));
      } catch {}
      await dlg.locator('[data-testid="roi-scan-input"]').setInputFiles({ name: 'ROI-signed-scan.png', mimeType: 'image/png', buffer: png });
      await dlg.getByText('ROI-signed-scan.png').waitFor();
      await shot(cc, '11b-cc-roi-signatures');
      await confirm.click();
      await dlg.getByText('Wet-signed copy on file').waitFor();
      await dlg.getByRole('button', { name: 'Close' }).last().click();
      await row.getByText('Wet-signed').waitFor();
      await shot(cc, '11c-cc-export');
    });

    await step('12. Executive dashboard and vessel history reflect the job', cc, async () => {
      await as(cc, 'cc', 'u-exec-01', '#/cc/vessels/v-bpride');
      await cc.getByText('MV Borneo Pride').first().waitFor();
      await cc.getByText(JID).first().waitFor();
      await shot(cc, '12-cc-vessel');
      await go(cc, '#/cc/dashboard');
      await cc.getByText('Operating performance').first().waitFor();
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
