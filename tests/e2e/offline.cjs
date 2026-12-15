// E2E: DEV offline safety – the browser is asked to keep the offline data, a photo and an SOS taken offline
// survive the app being killed right after "saved on device", a failed write to storage is reported instead of
// confirmed, the phone header never overlaps, the recovered queue is delivered once back online, and a browser
// without usable storage (IndexedDB) never shows "saved on device".
// "Killed" = Chromium renderer crash (Page.crash): no pagehide or visibilitychange, as when the OS stops the app.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const BASE = process.env.BASE || 'http://localhost:4173/';
const SURVEYOR = 'u-sv-agus'; // has MO-2027-000126 in progress in the seed
const OUT = path.join(__dirname, '..', '..', 'test-results', 'offline');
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
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
let current = null;
async function step(name, page, fn) {
  current = name;
  const t0 = Date.now();
  process.stdout.write(name.padEnd(74, '.') + ' ');
  try {
    await fn();
    console.log(`OK (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (e) {
    console.log('FAIL');
    console.log('  ' + e.message.split('\n').slice(0, 8).join('\n  '));
    try {
      if (!page.isClosed()) await shot(page, 'FAIL-' + name.replace(/[^a-z0-9]+/gi, '_').slice(0, 40));
    } catch {
      /* ignore */
    }
    throw e;
  }
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

// Make the persistent-storage answer predictable (first "no", then "yes") and count the requests.
const persistStub = () => {
  const sm = navigator.storage;
  if (!sm) return;
  let calls = 0;
  sm.persisted = async () => false;
  sm.persist = async () => calls++ > 0;
  Object.defineProperty(window, '__persistCalls', { get: () => calls });
  // Test switch: make writes of the device state fail as if the device were full.
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args) {
    if (this.name === 'devices' && window.__failDeviceWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    return put.apply(this, args);
  };
};

async function killTab(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  const crashed = page.waitForEvent('crash', { timeout: 5000 }).catch(() => null);
  cdp.send('Page.crash').catch(() => {});
  await crashed;
}

async function reopenSync(ctx) {
  const p = await ctx.newPage();
  watch(p, 'DEV');
  await p.setViewportSize({ width: 390, height: 844 });
  await go(p, '#/dev/sync');
  await p.getByText(/Upload queue \(\d+\)/).first().waitFor({ timeout: 30000 });
  await p.waitForTimeout(300);
  return p;
}
const mainText = (p) => p.locator('main').innerText();
const queueCount = async (p) => Number(((await mainText(p)).match(/Upload queue \((\d+)\)/i) || [])[1]);

async function captureSample(page) {
  await nav(page, '#/dev/capture');
  await page.getByRole('button', { name: /Sample photo/ }).last().click();
  await page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].filter((x) => /Save evidence/.test(x.textContent || ''));
    return b.length && !b[b.length - 1].disabled;
  }, null, { timeout: 15000 });
  await page.getByRole('button', { name: /Save evidence/ }).last().click();
}

async function measureHeader(page) {
  return page.evaluate(() => {
    const header = document.querySelector('header');
    const row = header.firstElementChild;
    const badge = [...header.querySelectorAll('span')].find((s) => s.textContent.trim() === 'DEV');
    const pill = header.querySelector('button[aria-label]');
    const sos = [...header.querySelectorAll('button')].find((x) => /SOS/.test(x.textContent || ''));
    const bubble = pill.querySelector('span.absolute');
    const b = badge.getBoundingClientRect();
    const p = pill.getBoundingClientRect();
    const word = badge.previousElementSibling;
    return {
      overlap: Math.max(0, Math.min(b.right, p.right) - Math.max(b.left, p.left)),
      overflow: row.scrollWidth - row.clientWidth,
      brandCut: word.scrollWidth > word.clientWidth + 1,
      bubbleGap: bubble && getComputedStyle(bubble).position === 'absolute' ? sos.getBoundingClientRect().left - bubble.getBoundingClientRect().right : null,
    };
  });
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(persistStub);
  let dev = await ctx.newPage();
  watch(dev, 'DEV');

  try {
    await step('1. DEV opens: the browser is asked once to keep the offline data', dev, async () => {
      await go(dev, '#/');
      await dev.getByText('Command Center').first().waitFor({ timeout: 60000 });
      await dev.evaluate((u) => localStorage.setItem('mo.session.dev', u), SURVEYOR);
      await go(dev, '#/dev');
      await dev.locator('header').getByText('DEV', { exact: true }).waitFor();
      await dev.waitForTimeout(500);
      expect((await dev.evaluate(() => window.__persistCalls)) === 1, 'persist() was not requested exactly once');
    });

    await step('2. Sync center: storage card – "Not guaranteed" → ask again → "Yes"', dev, async () => {
      await nav(dev, '#/dev/sync');
      const card = dev.locator('section, div').filter({ hasText: 'Storage on this device' }).last();
      await dev.getByText('Not guaranteed').first().waitFor();
      await dev.getByText(/MB of .* MB available to this app/).first().waitFor();
      await dev.getByRole('button', { name: 'Ask the browser again' }).click();
      await dev.getByText('Yes', { exact: true }).first().waitFor();
      expect((await dev.evaluate(() => window.__persistCalls)) === 2, 'persist() was not asked again');
      await card.scrollIntoViewIfNeeded();
      await shot(dev, '02-storage-card');
    });

    await step('3. Offline photo: survives the app being killed right after "saved on device"', dev, async () => {
      await nav(dev, '#/dev/sync');
      await dev.getByRole('switch', { name: /Offline mode/ }).click();
      await dev.waitForTimeout(600); // the switch itself is an ordinary (batched) change
      await captureSample(dev);
      await dev.getByText('Evidence saved on device').first().waitFor({ timeout: 20000 });
      await killTab(ctx, dev);
      dev = await reopenSync(ctx);
      const txt = await mainText(dev);
      expect(/Upload evidence/.test(txt), 'the photo upload is missing from the queue after the app was killed');
      expect((await queueCount(dev)) === 1, `expected 1 queued item, found ${await queueCount(dev)}`);
      expect(!/Last saved on the device\s*—/.test(txt), '"Last saved on the device" is empty');
    });

    await step('4. Offline SOS: survives the app being killed right after the confirmation', dev, async () => {
      await nav(dev, '#/dev/sos');
      const btn = dev.getByRole('button', { name: /Press and hold/ });
      await btn.scrollIntoViewIfNeeded();
      const box = await btn.boundingBox();
      await dev.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await dev.mouse.down();
      await dev.getByText('SOS raised (demo)').first().waitFor({ timeout: 20000 });
      await killTab(ctx, dev);
      dev = await reopenSync(ctx);
      const txt = await mainText(dev);
      expect(/EMERGENCY SOS/.test(txt), 'the SOS is missing from the queue after the app was killed');
      expect((await queueCount(dev)) === 2, `expected 2 queued items, found ${await queueCount(dev)}`);
      expect(txt.indexOf('EMERGENCY SOS') < txt.indexOf('Upload evidence'), 'the SOS is not first in the queue');
      await shot(dev, '04-queue-after-kill');
    });

    await step('5. Device storage full: no "saved" confirmation, red warning instead', dev, async () => {
      await dev.evaluate(() => (window.__failDeviceWrites = true));
      await captureSample(dev);
      await dev.getByText('Photo not saved on this device').first().waitFor({ timeout: 20000 });
      await dev.getByText(/Not saved on this device \(storage is full\)/).first().waitFor();
      expect((await dev.getByText('Evidence saved on device').count()) === 0, 'a "saved" confirmation was shown for a failed write');
      expect((await dev.getByText(/work is saved on this device/).count()) === 0, 'the offline banner still claims the work is saved');
      await shot(dev, '05-storage-full');
      await dev.evaluate(() => (window.__failDeviceWrites = false));
      await nav(dev, '#/dev/sync');
      await dev.getByRole('switch', { name: /Poor connectivity/ }).click(); // any change: the next good write clears the warning
      await dev.getByText(/Not saved on this device \(storage is full\)/).first().waitFor({ state: 'detached', timeout: 5000 });
      await dev.getByRole('switch', { name: /Poor connectivity/ }).click();
    });

    await step('6. Phone header (EN + ID, 320–768 px): no overlap, no overflow', dev, async () => {
      const bad = [];
      for (const lang of ['en', 'id']) {
        await dev.evaluate((l) => localStorage.setItem('mo.lang', l), lang);
        await go(dev, '#/dev');
        await dev.locator('header').getByText('DEV', { exact: true }).waitFor();
        await dev.waitForTimeout(800);
        for (const w of [320, 360, 375, 390, 412, 520, 768]) {
          await dev.setViewportSize({ width: w, height: 800 });
          await dev.waitForTimeout(150);
          const m = await measureHeader(dev);
          if (m.overlap > 0) bad.push(`${lang} ${w}px: DEV badge overlapped by ${m.overlap}px`);
          if (m.overflow > 0) bad.push(`${lang} ${w}px: header overflows by ${m.overflow}px`);
          if (w >= 360 && m.brandCut) bad.push(`${lang} ${w}px: "MARINE ONE" truncated`);
          if (m.bubbleGap !== null && m.bubbleGap < 1) bad.push(`${lang} ${w}px: pending count touches SOS`);
        }
        if (lang === 'id') {
          await dev.setViewportSize({ width: 360, height: 800 });
          await shot(dev, '06-header-id-360');
        }
      }
      await dev.evaluate(() => localStorage.setItem('mo.lang', 'en'));
      await dev.setViewportSize({ width: 390, height: 844 });
      expect(!bad.length, bad.join('; '));
    });

    await step('7. Back online: the recovered queue (SOS first) is delivered', dev, async () => {
      await go(dev, '#/dev/sync');
      await dev.getByRole('switch', { name: /Offline mode/ }).click();
      await dev.waitForFunction(() => /upload queue \(0\)/i.test(document.body.innerText), null, { timeout: 30000 });
      const log = await mainText(dev);
      expect(/EMERGENCY SOS[^\n]*– synced/.test(log), 'no "synced" log line for the SOS');
      await shot(dev, '07-delivered');
    });

    // A browser where IndexedDB cannot be used (as in some private windows or with site data blocked).
    const bareCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await bareCtx.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }));
    const bare = await bareCtx.newPage();
    watch(bare, 'DEV no storage');
    await step('8. No browser storage: never "saved on device", the cause is explained', bare, async () => {
      await go(bare, '#/');
      await bare.getByText('Command Center').first().waitFor({ timeout: 60000 });
      await bare.getByText(/Browser storage is unavailable –/).first().waitFor(); // the app-wide banner, outside DEV
      await bare.evaluate((u) => localStorage.setItem('mo.session.dev', u), SURVEYOR);
      await go(bare, '#/dev/sync');
      await bare.getByText(/Not saved on this device \(browser storage is unavailable\)/).first().waitFor();
      // DEV warns inside its own full-height layout: nothing above it may push the bottom navigation off-screen
      expect((await bare.getByText(/Browser storage is unavailable –/).count()) === 0, 'the app-wide banner is shown above the DEV layout');
      expect(await bare.evaluate(() => document.documentElement.scrollHeight <= innerHeight), 'the DEV layout is taller than the screen');
      await bare.getByRole('switch', { name: /Offline mode/ }).click();
      await captureSample(bare);
      await bare.getByText('Photo not saved on this device').first().waitFor({ timeout: 20000 });
      expect((await bare.getByText('Evidence saved on device').count()) === 0, 'a "saved" confirmation was shown without browser storage');
      await nav(bare, '#/dev/sync');
      const txt = await mainText(bare);
      expect(/Last saved on the device\s*—/.test(txt), '"Last saved on the device" shows a time without browser storage');
      expect(/Last save failed \(browser storage is unavailable\)/i.test(txt), 'the storage card does not explain the failed save');
      expect(/private window/.test(txt) && !/Free up space/.test(txt), 'the storage card gives the wrong advice');
      expect((await queueCount(bare)) === 1, 'the photo is not queued in memory');
      await bare.getByText(/Last save failed/i).first().scrollIntoViewIfNeeded();
      await shot(bare, '08-no-browser-storage');
    });
    await bareCtx.close();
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
