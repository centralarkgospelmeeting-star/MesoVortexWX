/**
 * E2E verification: FAA WeatherCams integration.
 * Map click on a real FAA camera -> popup shows the lazy-resolved still,
 * REFRESHING_SNAPSHOT classification, and honest snapshot labeling.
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
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.locator('canvas.maplibregl-canvas').first().waitFor({ timeout: 60_000 });
  await page.waitForFunction(() => window.__mesoMap?.isStyleLoaded(), null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  record('app loads', true, 'radar map ready');

  // Wait until FAA features render near Anchorage (poll rendered features —
  // the geojson source's internal data shape is not a stable API).
  await page.waitForFunction(async () => {
    const map = window.__mesoMap;
    if (!map || !map.getLayer('mv-cameras-layer')) return false;
    map.jumpTo({ center: [-149.9, 61.17], zoom: 8 });
    await new Promise((r) => setTimeout(r, 800));
    const hits = map.queryRenderedFeatures({ layers: ['mv-cameras-layer'] });
    return hits.some((h) => String(h.properties?.attribution || '').includes('FAA'));
  }, null, { timeout: 180_000 });
  record('FAA features present in camera layer', true, 'rendered FAA WeatherCams markers near Anchorage');

  const clickPoint = await page.evaluate(async () => {
    const map = window.__mesoMap;
    map.jumpTo({ center: [-149.9, 61.17], zoom: 8 });
    if (!map.getLayer('mv-cameras-layer')) return null;
    const canvas = map.getCanvas();
    const { width, height } = canvas;
    // Poll: after a jump the layer resamples on zoomend; give it time.
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => setTimeout(r, 1000));
      for (let y = 120; y < height - 60; y += 6) {
        for (let x = 80; x < width - 60; x += 6) {
          const hits = map.queryRenderedFeatures([x, y], { layers: ['mv-cameras-layer'] });
          const faa = hits.find((h) => String(h.properties?.attribution || '').includes('FAA'));
          if (faa) {
            return { x, y, name: faa.properties.name, mediaClass: faa.properties.mediaClass, faaCameraId: faa.properties.faaCameraId };
          }
        }
      }
    }
    return null;
  });
  record('FAA camera rendered near Anchorage', Boolean(clickPoint),
    clickPoint ? `${clickPoint.name} (${clickPoint.mediaClass}, id=${clickPoint.faaCameraId})` : 'no FAA feature found in viewport');

  if (clickPoint) {
    const box = await page.locator('canvas.maplibregl-canvas').boundingBox();
    await page.mouse.click(box.x + clickPoint.x, box.y + clickPoint.y);
    await page.waitForTimeout(2500);

    const dialogVisible = await page.locator('[role="dialog"][aria-label="Camera view"]').isVisible().catch(() => false);
    record('camera popup opens for FAA camera', dialogVisible, 'role=dialog Camera view');

    // The lazy still must actually load (naturalWidth > 0) via /api/cameras/faa/image
    await page.waitForFunction(() => {
      const img = document.querySelector('[role="dialog"] img');
      return img && img.complete && img.naturalWidth > 0;
    }, null, { timeout: 60_000 }).catch(() => {});
    const modal = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]');
      if (!d) return null;
      const img = d.querySelector('img');
      return {
        text: d.innerText.slice(0, 500),
        imgSrc: img?.getAttribute('src')?.slice(0, 120) || null,
        imgNatural: img ? img.naturalWidth : -1,
      };
    });
    record('FAA still loaded in popup', Boolean(modal && modal.imgNatural > 0),
      `naturalWidth=${modal?.imgNatural} src=${modal?.imgSrc}`);
    record('honest REFRESHING SNAPSHOT labeling',
      Boolean(modal && /Refreshing snapshot/i.test(modal.text)),
      (modal?.text || '').replace(/\n/g, ' | ').slice(0, 220));
    record('no LIVE_VIDEO mislabel for still',
      Boolean(modal && !/Live Stream|Live video/i.test(modal.text)),
      'popup does not claim continuous video for a still');
    await page.screenshot({ path: '/tmp/opencode/ui-faa-camera.png' });
  }
} catch (err) {
  record('E2E completed', false, String(err).slice(0, 300));
  await page.screenshot({ path: '/tmp/opencode/ui-faa-failure.png' }).catch(() => {});
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
