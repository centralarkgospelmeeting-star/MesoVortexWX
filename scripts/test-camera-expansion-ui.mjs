/**
 * E2E verification (2026-12-31 camera expansion):
 *  1. Mississippi DOT camera: popup lazy-resolves the official HLS stream.
 *  2. Texas DOT camera near DFW: popup shows the §17 nearby-weather strip
 *     with a VERIFIED METAR observation, labeled by distance/time.
 * Each section uses a fresh page (the app's left-click also opens a map
 * context menu, which must not leak state between sections).
 */
import { chromium } from '@playwright/test';

const BASE = 'http://127.0.0.1:3000';
const results = [];
function record(name, pass, detail) {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} :: ${name} :: ${detail}`);
}

async function openApp(page) {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.locator('canvas.maplibregl-canvas').first().waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => window.__mesoMap?.isStyleLoaded(), null, { timeout: 60_000 });
  await page.waitForTimeout(2000);
}

async function clickFeatureNear(page, center, zoom, attributionIncludes) {
  return page.evaluate(async ({ center, zoom, attributionIncludes }) => {
    const map = window.__mesoMap;
    map.jumpTo({ center, zoom });
    if (!map.getLayer('mv-cameras-layer')) return null;
    const canvas = map.getCanvas();
    const { width, height } = canvas;
    for (let attempt = 0; attempt < 10; attempt++) {
      await new Promise((r) => setTimeout(r, 900));
      for (let y = 230; y < height - 60; y += 6) {
        for (let x = 80; x < width - 60; x += 6) {
          const hits = map.queryRenderedFeatures([x, y], { layers: ['mv-cameras-layer'] });
          const hit = hits.find((h) => String(h.properties?.attribution || '').includes(attributionIncludes));
          if (hit) return { x, y, name: hit.properties.name, attribution: hit.properties.attribution };
        }
      }
    }
    return null;
  }, { center, zoom, attributionIncludes });
}

async function clickAndOpenDialog(page, point) {
  const dialog = page.locator('[role="dialog"][aria-label="Camera view"]');
  for (let attempt = 0; attempt < 3; attempt++) {
    const box = await page.locator('canvas.maplibregl-canvas').first().boundingBox().catch(() => null);
    if (!box) return false;
    await page.mouse.click(box.x + point.x, box.y + point.y);
    const opened = await dialog.waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false);
    if (opened) return true;
    // A map context menu may have opened instead/also; dismiss and retry click.
    await page.mouse.click(box.x + 40, box.y + 40).catch(() => {});
    await page.waitForTimeout(600);
  }
  return dialog.isVisible().catch(() => false);
}

const browser = await chromium.launch({ headless: true });

// --- Section 1: MS lazy HLS ---
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR(MS):', String(e).slice(0, 160)));
  try {
    await openApp(page);
    const pt = await clickFeatureNear(page, [-90.16, 32.33], 8, 'Mississippi DOT');
    record('MDOT camera rendered (Jackson MS)', Boolean(pt), pt ? `${pt.name} (${pt.attribution})` : 'not found');
    if (pt) {
      const opened = await clickAndOpenDialog(page, pt);
      record('MDOT popup opens', opened, opened ? 'dialog visible' : 'dialog never appeared');
      await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"] video')), null, { timeout: 60_000 }).catch(() => {});
      const st = await page.evaluate(() => {
        const d = document.querySelector('[role="dialog"]');
        return { hasVideo: Boolean(d?.querySelector('video')), text: (d?.innerText || '').slice(0, 260) };
      });
      record('MDOT HLS video element mounted', st.hasVideo, st.hasVideo ? 'video present after lazy ms-stream resolve' : `no video; dialog text: ${st.text.replace(/\n/g, ' | ')}`);
      await page.screenshot({ path: '/tmp/opencode/ui-mdot.png' });
    }
  } catch (err) {
    record('MS section completed', false, String(err).slice(0, 260));
  }
  await page.close();
}

// --- Section 2: nearby weather strip (DFW TX) ---
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => console.log('PAGEERROR(TX):', String(e).slice(0, 160)));
  try {
    await openApp(page);
    const pt = await clickFeatureNear(page, [-97.04, 32.9], 8, 'Texas DOT');
    record('TX DOT camera rendered (DFW)', Boolean(pt), pt ? pt.name : 'not found');
    if (pt) {
      const opened = await clickAndOpenDialog(page, pt);
      record('TX popup opens', opened, opened ? 'dialog visible' : 'dialog never appeared');
      const strip = page.locator('[data-testid="camera-nearby-weather"]');
      await strip.waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
      const stripText = (await strip.textContent().catch(() => '')) || '';
      record('nearby-weather strip shown', Boolean(stripText), stripText.replace(/\s+/g, ' ').slice(0, 240));
      record('strip labeled as nearest observation with distance',
        /Nearest observation/i.test(stripText) && /km away/i.test(stripText) && /Verified|Provisional/i.test(stripText),
        'label + distance + QC present');
      await page.screenshot({ path: '/tmp/opencode/ui-tx-weather2.png' });
    }
  } catch (err) {
    record('TX section completed', false, String(err).slice(0, 260));
  }
  await page.close();
}

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
