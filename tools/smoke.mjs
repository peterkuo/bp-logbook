import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { isAllowedPreviewFile } from './preview.mjs';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream'
};

async function checkRemoteUrl(baseUrl) {
  const expected = readFileSync(new URL('../version.js', import.meta.url), 'utf8').match(/RELEASE\s*=\s*'([^']+)'/)?.[1] || '';
  const target = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
  const [home, ver, offline] = await Promise.all([
    fetch(target),
    fetch(target + 'version.js'),
    fetch(target + 'offline.html')
  ]);
  const issues = [];
  if (!home.ok) issues.push(`index HTTP ${home.status}`);
  if (!ver.ok) issues.push(`version.js HTTP ${ver.status}`);
  if (!offline.ok) issues.push(`offline.html HTTP ${offline.status}`);
  const verText = ver.ok ? await ver.text() : '';
  if (expected && !verText.includes(expected)) issues.push(`version mismatch: expected ${expected}`);
  if (issues.length) {
    console.error('FAIL pages-smoke:', issues.join('; '));
    process.exit(1);
  }
  console.log(`PASS pages-smoke: ${target} (${expected || 'ok'}, index/version/offline 200)`);
}

async function attachListenerTracker(page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    window.__testCopies = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.__testCopies.push(text); } } });
    window.__smokeWired = new WeakSet();
    const orig = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (this instanceof Element && (type === 'click' || type === 'pointerdown' || type === 'pointerup' || type === 'change' || type === 'input')) {
        window.__smokeWired.add(this);
      }
      return orig.call(this, type, listener, options);
    };
  });
}

async function checkVisibleButtonsLiveness(page, failures, label = 'liveness') {
  const count = await page.locator('button:visible:not([disabled]):not([data-smoke-skip])').count();
  let checked = 0;
  for (let i = 0; i < count; i++) {
    const btn = page.locator('button:visible:not([disabled]):not([data-smoke-skip])').nth(i);
    if (!(await btn.isVisible().catch(() => false))) continue;
    const info = await btn.evaluate(el => ({
      id: el.id || '',
      text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30),
      hasHandler: Boolean(
        el.onclick ||
        el.getAttribute('onclick') ||
        el.closest('form[method="dialog"]') ||
        (window.__smokeWired && window.__smokeWired.has(el))
      )
    }));
    try {
      await btn.click({ timeout: 2000 });
    } catch (err) {
      failures.push(`[${label}] UNCLICKABLE button #${info.id} ("${info.text}"): ${err.message.split('\n')[0]}`);
      continue;
    }
    if (!info.hasHandler) {
      failures.push(`[${label}] DEAD CONTROL: #${info.id || '(no-id)'} ("${info.text}") has no listener`);
    }
    await page.evaluate(() => {
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
    });
    checked++;
  }
  return checked;
}

async function checkExtremeLocales(page, failures) {
  await page.click('#help');
  const select = page.locator('#language');
  let tested = 0;
  for (const lang of ['de', 'ar']) {
    await select.selectOption(lang);
    const { overflow, dir } = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      dir: document.documentElement.dir
    }));
    if (overflow) failures.push(`[locale:${lang}] horizontal overflow detected`);
    if (lang === 'ar' && dir !== 'rtl') failures.push(`[locale:ar] expected dir="rtl", got "${dir}"`);
    tested++;
  }
  await page.click('#close');
  return tested;
}

async function checkCoreWorkflow(page, failures) {
  // Test swap detection (78 / 128 -> swap -> 128 / 78) and saving, then Doctor View
  await page.click('#slotSys');
  for (const d of ['7', '8']) await page.click(`.key-btn[data-digit="${d}"]`);
  await page.click('#slotDia');
  for (const d of ['1', '2', '8']) await page.click(`.key-btn[data-digit="${d}"]`);
  const swapVisible = await page.isVisible('#swapBtn');
  if (!swapVisible) failures.push('[flow] swapBtn not visible when SYS <= DIA');
  else await page.click('#swapBtn');

  await page.click('#slotPulse');
  for (const d of ['7', '2']) await page.click(`.key-btn[data-digit="${d}"]`);

  await page.click('#saveBtn');
  await page.click('#tabDoctor');
  const tableText = await page.textContent('#doctorRows');
  if (!tableText?.includes('128/78')) failures.push('[flow] Doctor View missing saved 128/78');

  // Observe the generated PNG without writing a health report to disk.
  await page.evaluate(() => {
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && this.href.startsWith('data:image/png;base64,iVBORw0KGgo')) {
        window.__pngCreated = this.download.endsWith('.png');
        return;
      }
      original.call(this);
    };
  });
  await page.click('#exportPngBtn');
  await page.waitForFunction(() => window.__pngCreated && document.querySelector('#exportStatus').textContent.trim(), null, { timeout: 6000 });
  const status = await page.textContent('#exportStatus');
  if (!status?.trim()) failures.push('[flow] exportPngBtn produced no status feedback');
}

async function checkCorruptStorageResilience(page, failures) {
  await page.evaluate(() => {
    try {
      localStorage.setItem('bpLogbook.entries.v1', '{corrupt');
      localStorage.setItem('__smoke_corrupt__', '{corrupt');
    } catch {}
  });
  await page.reload({ waitUntil: 'networkidle' });
  const hasVisibleBody = await page.evaluate(() => document.body && document.body.innerText.trim().length > 0);
  if (!hasVisibleBody) failures.push('[storage] blank screen after corrupt localStorage reload');
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
}

async function runBrowserSmoke() {
  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error('FAIL smoke: playwright not installed.');
    process.exit(1);
  }

  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(new URL('../' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': types[extname(file)] || 'text/plain; charset=utf-8' });
        res.end(data);
        return;
      } catch {}
    }
    res.writeHead(404).end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/`;
  const browser = await playwright.chromium.launch();
  const failures = [];
  let checkedButtons = 0;
  let checkedLocales = 0;
  let checkedOffline = false;
  const viewports = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'mobile', width: 390, height: 844 }
  ];

  try {
    for (const vp of viewports) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await attachListenerTracker(page);
      page.on('console', msg => { if (msg.type() === 'error') failures.push(`[${vp.name}] console.error: ${msg.text()}`); });
      page.on('pageerror', err => failures.push(`[${vp.name}] pageerror: ${err.message}`));
      page.on('response', res => { if (res.status() >= 400) failures.push(`[${vp.name}] HTTP ${res.status()}: ${res.url()}`); });
      await page.goto(url, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) failures.push(`[${vp.name}] horizontal overflow detected`);
      if (vp.name === 'desktop') {
        await checkCoreWorkflow(page, failures);
        await page.click('#tabRecord');
        checkedButtons = await checkVisibleButtonsLiveness(page, failures, 'liveness');
        await checkCorruptStorageResilience(page, failures);
      } else if (vp.name === 'mobile') {
        checkedLocales = await checkExtremeLocales(page, failures);
      }
      await page.close();
    }

    const offlinePath = new URL('../offline.html', import.meta.url);
    if (!existsSync(offlinePath)) failures.push('[offline] missing offline.html');
    else {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await attachListenerTracker(page);
      page.on('console', msg => { if (msg.type() === 'error') failures.push(`[offline] console.error: ${msg.text()}`); });
      page.on('pageerror', err => failures.push(`[offline] pageerror: ${err.message}`));
      await page.goto(offlinePath.href, { waitUntil: 'load' });
      if (page.url() !== offlinePath.href) failures.push('[offline] unexpected document URL');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) failures.push('[offline] horizontal overflow detected');
      await checkVisibleButtonsLiveness(page, failures, 'offline-liveness');
      await page.close();
      checkedOffline = true;
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error(`FAIL smoke (${failures.length} issues):\n` + failures.join('\n'));
    process.exit(1);
  }
  console.log(`PASS smoke: desktop+mobile, ${checkedButtons} live buttons, flow+PNG ok, corrupt-storage ok, ${checkedLocales} extreme locales(de/ar), file://offline=${checkedOffline}, 0 errors/overflow`);
}

const urlFlag = process.argv.indexOf('--url');
if (urlFlag !== -1 && process.argv[urlFlag + 1]) {
  await checkRemoteUrl(process.argv[urlFlag + 1]);
} else {
  await runBrowserSmoke();
}
