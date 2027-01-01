/**
 * E2E verification: Observed Soundings map (MapLibre) + AtmosphericAnalysisPanel.
 * Runs against http://127.0.0.1:3000 (production server).
 * Verifies real behavior: markers from the live roster, click -> panel ->
 * real observed profile -> Skew-T/hodograph canvases actually painted.
 */
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:3000';
const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} :: ${name} :: ${detail}`);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', (e) => console.log('PAGEERROR:', String(e).slice(0, 200)));

try {
  // 1. Load the workstation
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('canvas.maplibregl-canvas').first().waitFor({ timeout: 60_000 });
  record('app loads (radar MapLibre canvas)', true, 'canvas.maplibregl-canvas present');

  // dismiss any PWA/install overlay if present
  const dismiss = page.locator('button:has-text("Not now"), button:has-text("Skip"), button:has-text("✕")').first();
  if (await dismiss.isVisible().catch(() => false)) { await dismiss.click().catch(() => {}); await page.waitForTimeout(400); }

  // 2. Open main menu -> Observed Soundings Map
  await page.locator('[title="Menu & Layer Selector"]').click({ timeout: 15_000 });
  await page.waitForTimeout(600);
  // "Observed Soundings Map" uniquely matches the SOUNDING_MAP item
  // (the sibling item reads "Observed Soundings (RAOB)").
  const menuButton = page.locator('button:has-text("Observed Soundings Map")').first();
  await menuButton.waitFor({ state: 'visible', timeout: 15_000 });
  await menuButton.click();
  record('menu opens Observed Soundings Map', true, 'clicked menu item');

  // 3. Overlay + map container appear
  await page.locator('[data-testid="soundings-map"]').waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  record('soundings overlay mounted (MapLibre)', true, 'data-testid=soundings-map visible');

  // 4. Markers load from the live roster (this exercises the whole new stack)
  await page.waitForFunction(
    () => document.querySelectorAll('button[aria-label*="open observed sounding"]').length > 0,
    null, { timeout: 90_000 }
  );
  const markerCount = await page.locator('button[aria-label*="open observed sounding"]').count();
  record('station markers rendered', markerCount >= 30, `${markerCount} markers (expect ~69 for latest window)`);

  // capture a marker id for the click test
  const markerTexts = await page.locator('button[aria-label*="open observed sounding"]').allTextContents();
  console.log('marker ids sample:', markerTexts.slice(0, 12).join(','));

  // 5. Time filter: switch to 7 days, ensure roster reloads without error
  const beforeFilter = markerCount;
  await page.locator('select[aria-label="Sounding time window"]').selectOption('7d');
  await page.waitForTimeout(25_000); // 7d window = 14 cycle scans first time
  // Scope to the soundings overlay's own error banner — the main app behind
  // the overlay renders weather-alert banners with role="alert" too.
  const errBanner = await page.locator('[role="alert"]:has-text("DATA UNAVAILABLE")').count();
  const afterFilter = await page.locator('button[aria-label*="open observed sounding"]').count();
  record('7-day window filter works', errBanner === 0 && afterFilter >= beforeFilter,
    `markers ${beforeFilter} -> ${afterFilter}, error banners: ${errBanner}`);

  // back to latest
  await page.locator('select[aria-label="Sounding time window"]').selectOption('latest');
  await page.waitForTimeout(8_000);

  // 6. Click a marker (prefer KOUN — verified real station)
  let target = page.locator('button[aria-label*="open observed sounding"]', { hasText: /^KOUN$/ }).first();
  if (!(await target.count().catch(() => 0))) target = page.locator('button[aria-label*="open observed sounding"]').first();
  const targetId = (await target.textContent().catch(() => '')) || 'first';
  await target.click({ timeout: 10_000 });
  record('marker click selects station', true, `clicked ${targetId}`);

  // 7. Panel opens with station header
  await page.locator('text=/^Sounding$/').first().waitFor({ timeout: 15_000 });
  const panelText = await page.locator('div.fixed.right-4').first().textContent().catch(() => '');
  record('analysis panel opened', /Sounding/.test(panelText || ''), (panelText || '').slice(0, 120));

  // 8. Panel fetches the real observed profile and computes indices
  await page.waitForFunction(
    () => document.body.innerText.includes('SBCAPE'),
    null, { timeout: 90_000 }
  );
  const bodyText = await page.evaluate(() => document.body.innerText);
  const sbcape = bodyText.match(/SBCAPE\s*([\-0-9.]+)/i);
  const cin = bodyText.match(/\bCIN\s*([\-0-9.]+)/i);
  const lcl = bodyText.match(/LCL\s*([\-0-9.]+)/i);
  const shear = bodyText.match(/Shear 0[–-]6 km\s*([\-0-9.]+)/i);
  record('indices rendered from real profile', Boolean(sbcape),
    `SBCAPE=${sbcape?.[1] ?? '?'} CIN=${cin?.[1] ?? '?'} LCL=${lcl?.[1] ?? '?'} shear=${shear?.[1] ?? '?'}`);

  // 9. Skew-T + hodograph canvases actually painted (non-background pixels)
  const canvasInfo = await page.evaluate(() => {
    const out = [];
    for (const c of document.querySelectorAll('canvas')) {
      const rect = c.getBoundingClientRect();
      if (rect.width < 100 || rect.height < 100) continue; // skip tiny/map canvases? map is big; check paint instead
      try {
        const ctx = c.getContext('2d');
        if (!ctx) { out.push({ w: c.width, h: c.height, painted: -1, note: 'no 2d ctx (webgl?)' }); continue; }
        const data = ctx.getImageData(0, 0, c.width, c.height).data;
        let nonBg = 0;
        for (let i = 0; i < data.length; i += 40) { // sample every 10th pixel
          const r = data[i], g = data[i + 1], b = data[i + 2];
          // panel background is #071426-ish; count clearly different pixels
          if (Math.abs(r - 7) > 24 || Math.abs(g - 20) > 24 || Math.abs(b - 38) > 24) nonBg++;
        }
        out.push({ w: c.width, h: c.height, painted: nonBg });
      } catch (e) { out.push({ w: c.width, h: c.height, painted: -2, note: String(e).slice(0, 80) }); }
    }
    return out;
  });
  const chartCanvases = canvasInfo.filter((c) => c.painted > 500);
  record('Skew-T/hodograph canvases painted', chartCanvases.length >= 1,
    JSON.stringify(canvasInfo).slice(0, 300));

  // 10. Screenshots for the record
  await page.screenshot({ path: '/tmp/opencode/ui-soundings-map.png' });
  await page.screenshot({ path: '/tmp/opencode/ui-soundings-panel.png' });
  record('screenshots captured', true, '/tmp/opencode/ui-soundings-*.png');
} catch (err) {
  record('E2E run completed', false, String(err).slice(0, 300));
  await page.screenshot({ path: '/tmp/opencode/ui-failure.png' }).catch(() => {});
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);