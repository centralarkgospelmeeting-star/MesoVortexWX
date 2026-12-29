import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';

async function rightClickAt(page, x, y) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'right', clickCount: 1 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'right', clickCount: 1 });
}

async function openMap(page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__mesoMap?.isStyleLoaded(), null, { timeout: 45_000 });
  await page.locator('canvas.maplibregl-canvas').waitFor({ timeout: 20_000 });
  // Wait for React's mapReady effect to attach the application listeners.
  await page.waitForTimeout(1200);
}

async function rightClickCanvasPoint(page, point) {
  const bounds = await page.locator('canvas.maplibregl-canvas').boundingBox();
  expect(bounds).not.toBeNull();
  await rightClickAt(page, bounds.x + point.x, bounds.y + point.y);
}

async function findRenderedFeaturePoint(page, layerIds) {
  return page.evaluate((requestedLayers) => {
    const map = window.__mesoMap;
    if (!map) return null;
    const layers = requestedLayers.filter((id) => map.getLayer(id));
    if (!layers.length) return null;
    const canvas = map.getCanvas();
    const { width, height } = canvas;
    const rect = canvas.getBoundingClientRect();
    for (let y = 140; y < height - 40; y += 8) {
      for (let x = 70; x < width - 40; x += 8) {
        const target = document.elementFromPoint(rect.left + x, rect.top + y);
        if (target !== canvas && !canvas.contains(target)) continue;
        const feature = map.queryRenderedFeatures([x, y], { layers })[0];
        if (feature) return { x, y, layerId: feature.layer.id, featureId: feature.id ?? null, properties: feature.properties || {} };
      }
    }
    return null;
  }, layerIds);
}

async function getEmptyMapPoint(page) {
  return page.evaluate(() => {
    const map = window.__mesoMap;
    if (!map) return null;
    const categoryLayers = [
      'mv-warnings-fill', 'mv-warnings-line-outer', 'mv-warnings-line-inner',
      'mv-cameras-layer', 'mv-spotters-position', 'mv-spotters-halo',
      'mv-reports-point', 'mv-reports-icon',
    ].filter((id) => map.getLayer(id));
    const canvas = map.getCanvas();
    const { width, height } = canvas;
    for (let y = 140; y < height - 40; y += 24) {
      for (let x = 80; x < width - 40; x += 24) {
        const clientX = canvas.getBoundingClientRect().left + x;
        const clientY = canvas.getBoundingClientRect().top + y;
        const target = document.elementFromPoint(clientX, clientY);
        if (target !== canvas && !canvas.contains(target)) continue;
        if (!map.queryRenderedFeatures([x, y], { layers: categoryLayers }).length) return { x, y };
      }
    }
    return null;
  });
}

test('empty-map right-click opens menu and Escape dismisses it', async ({ page }) => {
  await openMap(page);
  const point = await getEmptyMapPoint(page);
  expect(point, 'expected an empty point in the visible map').not.toBeNull();
  await rightClickCanvasPoint(page, point);

  const menu = page.getByTestId('map-context-menu');
  await expect(menu).toBeVisible({ timeout: 5000 });
  await expect(menu).toContainText('Map location');
  await expect(menu).toContainText('Get Point Sounding');

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('outside click dismisses the map context menu', async ({ page }) => {
  await openMap(page);
  const point = await getEmptyMapPoint(page);
  expect(point).not.toBeNull();
  await rightClickCanvasPoint(page, point);
  const menu = page.getByTestId('map-context-menu');
  await expect(menu).toBeVisible();

  const menuBounds = await menu.boundingBox();
  const viewport = page.viewportSize();
  expect(menuBounds).not.toBeNull();
  const corners = [
    { x: 8, y: 8 },
    { x: viewport.width - 8, y: 8 },
    { x: 8, y: viewport.height - 8 },
    { x: viewport.width - 8, y: viewport.height - 8 },
  ];
  const outside = corners.find(({ x, y }) => x < menuBounds.x || x > menuBounds.x + menuBounds.width || y < menuBounds.y || y > menuBounds.y + menuBounds.height);
  expect(outside, 'expected a viewport corner outside the context menu').toBeDefined();
  await page.waitForTimeout(100);
  await page.mouse.click(outside.x, outside.y);
  await expect(menu).toBeHidden();

  // A later ordinary left-click still follows the established map click path.
  const canvas = await page.locator('canvas.maplibregl-canvas').boundingBox();
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect(menu).toBeVisible();
});

test('left-click behavior remains unchanged', async ({ page }) => {
  await openMap(page);
  const bounds = await page.locator('canvas.maplibregl-canvas').boundingBox();
  expect(bounds).not.toBeNull();
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await expect(page.getByTestId('map-context-menu')).toBeVisible({ timeout: 5000 });
  await expect(page.getByTestId('map-context-menu')).toContainText('Map location');
});

test('right-click on a live warning opens warning actions', async ({ page }) => {
  test.setTimeout(120_000);
  await openMap(page);
  const response = await page.request.get('/api/warnings', { timeout: 45_000 });
  expect(response.ok()).toBe(true);
  const collection = await response.json();
  const warningFeatures = collection.features?.filter((feature) => feature.geometry) || [];
  test.skip(!warningFeatures.length, 'the live NWS feed currently has no warning polygon to exercise');

  let point = null;
  for (const feature of warningFeatures.slice(0, 20)) {
    const bounds = await page.evaluate((geometry) => {
      const pairs = [];
      const visit = (value) => {
        if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') pairs.push(value);
        else if (Array.isArray(value)) value.forEach(visit);
      };
      visit(geometry.coordinates);
      if (!pairs.length) return null;
      const xs = pairs.map(([lon]) => lon);
      const ys = pairs.map(([, lat]) => lat);
      return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
    }, feature.geometry);
    if (!bounds) continue;
    await page.evaluate((bbox) => window.__mesoMap.fitBounds(bbox, { padding: 80, duration: 0 }), bounds);
    await page.waitForTimeout(450);
    point = await findRenderedFeaturePoint(page, ['mv-warnings-fill', 'mv-warnings-line-outer', 'mv-warnings-line-inner']);
    if (point) break;
  }
  test.skip(!point, 'no live warning polygon rendered in the browser viewport after fitting active NWS warning areas');

  await rightClickCanvasPoint(page, point);
  const menu = page.getByTestId('map-context-menu');
  await expect(menu).toBeVisible();
  await expect(menu).toContainText('Warning');
  await expect(menu).toContainText('View Full Warning');
});

for (const featureCase of [
  { layer: 'mv-cameras-layer', type: 'Camera', action: 'Open Camera' },
  { layer: 'mv-spotters-position', type: 'Spotter', action: 'View Spotter Details' },
  { layer: 'mv-reports-point', type: 'Storm-report', action: 'View Full Report' },
]) {
  test(`right-click on a live ${featureCase.type} opens matching actions`, async ({ page }) => {
    test.setTimeout(120_000);
    await openMap(page);
    if (featureCase.type === 'Spotter' || featureCase.type === 'Storm-report') {
      const response = await page.request.get('/api/spotter?mode=all', { timeout: 45_000 });
      expect(response.ok()).toBe(true);
      const collection = await response.json();
      const kind = featureCase.type === 'Spotter' ? 'position' : 'report';
      const realFeature = collection.features?.find((feature) => feature.properties?.kind === kind && feature.geometry?.type === 'Point');
      test.skip(!realFeature, `the live upstream feed has no ${featureCase.type} feature`);
      if (featureCase.type === 'Spotter' || featureCase.type === 'Storm-report') {
        const [lon, lat] = realFeature.geometry.coordinates;
        await page.evaluate(([featureLon, featureLat]) => window.__mesoMap.jumpTo({ center: [featureLon, featureLat], zoom: 6 }), [lon, lat]);
        await page.waitForTimeout(600);
      }
    }
    const point = await findRenderedFeaturePoint(page, [featureCase.layer]);
    test.skip(!point, `no live ${featureCase.type} marker is currently rendered in the viewport`);
    await rightClickCanvasPoint(page, point);
    const menu = page.getByTestId('map-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText(featureCase.type);
    await expect(menu).toContainText(featureCase.action);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });
}

test('overlapping live features can be selected from the context menu', async ({ page }) => {
  test.setTimeout(120_000);
  await openMap(page);
  await page.evaluate(() => window.__mesoMap.setZoom(3.5));
  await page.waitForTimeout(600);
  const point = await page.evaluate(() => {
    const map = window.__mesoMap;
    const layers = [
      ['mv-warnings-fill', 'warning'], ['mv-cameras-layer', 'camera'],
      ['mv-spotters-position', 'spotter'], ['mv-reports-point', 'storm-report'],
    ].filter(([id]) => map.getLayer(id));
    if (layers.length < 2) return null;
    const canvas = map.getCanvas();
    const rect = canvas.getBoundingClientRect();
    for (let y = 140; y < canvas.height - 40; y += 4) {
      for (let x = 70; x < canvas.width - 40; x += 4) {
        const target = document.elementFromPoint(rect.left + x, rect.top + y);
        if (target !== canvas && !canvas.contains(target)) continue;
        const hits = map.queryRenderedFeatures([x, y], { layers: layers.map(([id]) => id) });
        const unique = new Map();
        for (const hit of hits) {
          const type = layers.find(([id]) => id === hit.layer.id)?.[1];
          if (!type) continue;
          const props = hit.properties || {};
          const id = hit.id ?? props.id ?? props.name ?? props.event ?? JSON.stringify(props);
          unique.set(`${type}:${id}`, { type, id });
        }
        if (unique.size > 1) return { x, y, count: unique.size };
      }
    }
    return null;
  });
  test.skip(!point, 'no naturally overlapping live map features were available in the viewport');
  await rightClickCanvasPoint(page, point);
  const options = page.getByTestId('context-feature-option');
  const menu = page.getByTestId('map-context-menu');
  await expect(menu).toBeVisible({ timeout: 5000 });
  await expect.poll(() => options.count(), { timeout: 5000 }).toBeGreaterThan(1);
  await options.nth(1).click({ timeout: 10_000 });
  await expect(options.nth(1)).toHaveAttribute('aria-pressed', 'true');
});

test('context-menu handler is registered exactly once', async () => {
  const source = await readFile(new URL('../components/RadarMap.tsx', import.meta.url), 'utf8');
  const registrations = source.match(/map\.on\('contextmenu',\s*handler\)/g) || [];
  expect(registrations).toHaveLength(1);
});
