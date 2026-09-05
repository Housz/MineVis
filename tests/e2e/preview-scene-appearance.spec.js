import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const monitoringGraph = JSON.parse(
  fs.readFileSync(path.resolve('src/presets/graphs/Environmental_Monitoring.json'), 'utf8')
);

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (
      message.type() === 'error' ||
      (message.type() === 'warning' && /Maximum call stack|Blocked aria-hidden|ECharts|Can't get DOM width or height/i.test(text))
    ) errors.push(text);
  });
  return errors;
}

async function openPreview(page) {
  await page.addInitScript((graph) => {
    localStorage.setItem('minevis.graph', JSON.stringify(graph));
    if (!sessionStorage.getItem('scene-appearance-e2e-ready')) {
      Object.keys(localStorage)
        .filter((key) => key.startsWith('minevis.preview.scene-appearance.'))
        .forEach((key) => localStorage.removeItem(key));
      sessionStorage.setItem('scene-appearance-e2e-ready', 'true');
    }
    Object.keys(localStorage)
      .filter((key) => key.startsWith('minevis.preview.layout.'))
      .forEach((key) => localStorage.removeItem(key));
  }, monitoringGraph);
  await page.goto('/preview.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(
    () => page.evaluate(() => Boolean(window.minevisPreviewDebug?.loadingMetrics?.ready)),
    { timeout: 120_000 }
  ).toBe(true);
}

test('Scene appearance controls update, persist, and do not interfere with ViewHelper picking', async ({ page }) => {
  const errors = collectErrors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPreview(page);

  const toolbar = page.locator('[data-scene-viewport-toolbar]');
  const appearanceButton = toolbar.locator('.scene-appearance-button');
  await expect(appearanceButton).toBeVisible();
  await expect(page.locator('.runtime-scene > canvas.scene-main-canvas')).toHaveCount(1);
  await expect(page.locator('.runtime-scene > canvas:not(.scene-main-canvas)')).toHaveCount(0);

  const initial = await page.evaluate(() => {
    const scene = window.minevisPreviewDebug.sceneManager;
    return {
      state: scene.appearanceController.getState(),
      lightKits: scene.scene.children.filter((item) => item.name === 'minevis-scene-lighting').length,
      viewHelper: Boolean(scene.viewHelper?.isViewHelper),
      helperVisible: scene.isViewHelperVisible()
    };
  });
  expect(initial.state.background).toBe('#000000');
  expect(initial.state.ambientIntensity).toBe(3);
  expect(initial.state.keyIntensity).toBe(10);
  expect(initial.state.fillIntensity).toBe(10);
  expect(initial.lightKits).toBe(1);
  expect(initial.viewHelper).toBe(true);
  expect(initial.helperVisible).toBe(true);

  await page.evaluate(() => {
    const scene = window.minevisPreviewDebug.sceneManager;
    window.__sceneAppearanceBlankPicks = 0;
    const previous = scene.onBlankPick;
    scene.onBlankPick = (payload) => {
      window.__sceneAppearanceBlankPicks += 1;
      previous?.(payload);
    };
  });

  await appearanceButton.click();
  const popover = toolbar.locator('.scene-appearance-popover');
  await expect(popover).toBeVisible();
  const [popoverBox, sceneBox] = await Promise.all([
    popover.boundingBox(),
    page.locator('.runtime-scene').boundingBox()
  ]);
  expect(popoverBox.x).toBeGreaterThanOrEqual(sceneBox.x);
  expect(popoverBox.y).toBeGreaterThanOrEqual(sceneBox.y);
  expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(sceneBox.x + sceneBox.width + 1);
  expect(popoverBox.y + popoverBox.height).toBeLessThanOrEqual(sceneBox.y + sceneBox.height + 1);

  await toolbar.locator('[data-scene-background="#111821"]').click();
  await expect.poll(() => page.evaluate(
    () => window.minevisPreviewDebug.sceneManager.scene.background.getHexString()
  )).toBe('111821');
  expect(await page.evaluate(() => window.__sceneAppearanceBlankPicks)).toBe(0);

  await toolbar.locator('[data-scene-lighting-preset]').selectOption('studio');
  await expect.poll(() => page.evaluate(() => {
    const scene = window.minevisPreviewDebug.sceneManager;
    return {
      preset: scene.appearanceController.getState().lightingPreset,
      reference: scene.appearanceController.getState().lightReference,
      key: scene.appearanceController.lightObjects.key.intensity,
      fill: scene.appearanceController.lightObjects.fill.intensity
    };
  })).toEqual({ preset: 'studio', reference: 'camera', key: 7.5, fill: 2.5 });

  await toolbar.locator('.scene-lighting-advanced > summary').click();
  await toolbar.locator('[data-scene-range="ambientIntensity"]').evaluate((input) => {
    input.value = '2.6';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => {
    const scene = window.minevisPreviewDebug.sceneManager;
    return {
      preset: scene.appearanceController.getState().lightingPreset,
      ambient: scene.appearanceController.lightObjects.ambient.intensity
    };
  })).toEqual({ preset: 'custom', ambient: 2.6 });

  const helperToggle = toolbar.locator('[data-scene-view-helper]');
  await helperToggle.uncheck();
  await expect.poll(() => page.evaluate(
    () => window.minevisPreviewDebug.sceneManager.appearanceController.getState().viewHelperVisible
  )).toBe(false);
  await helperToggle.check();

  const helperOverlayState = await page.evaluate(() => {
    const scene = window.minevisPreviewDebug.sceneManager;
    const originalRender = scene.viewHelper.render;
    let autoClearDuringRender = null;
    scene.renderer.autoClear = true;
    scene.viewHelper.render = (renderer) => {
      autoClearDuringRender = renderer.autoClear;
    };
    try {
      scene.renderViewHelper();
    } finally {
      scene.viewHelper.render = originalRender;
    }
    return {
      autoClearDuringRender,
      autoClearAfterRender: scene.renderer.autoClear
    };
  });
  expect(helperOverlayState).toEqual({
    autoClearDuringRender: false,
    autoClearAfterRender: true
  });

  const sceneColorCount = await page.evaluate(() => {
    const scene = window.minevisPreviewDebug.sceneManager;
    const renderer = scene.renderer;
    renderer.render(scene.scene, scene.camera);
    scene.renderViewHelper();
    const gl = renderer.getContext();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const colors = new Set();
    const sampleWidth = Math.floor(width * 0.75);
    for (let y = 0; y < height; y += 8) {
      for (let x = 0; x < sampleWidth; x += 8) {
        const offset = (y * width + x) * 4;
        colors.add(`${pixels[offset]},${pixels[offset + 1]},${pixels[offset + 2]}`);
        if (colors.size > 8) return colors.size;
      }
    }
    return colors.size;
  });
  expect(sceneColorCount).toBeGreaterThan(4);

  await toolbar.locator('[data-scene-background="#273444"]').click();
  await page.waitForTimeout(260);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect.poll(
    () => page.evaluate(() => Boolean(window.minevisPreviewDebug?.loadingMetrics?.ready)),
    { timeout: 120_000 }
  ).toBe(true);
  await expect.poll(() => page.evaluate(
    () => window.minevisPreviewDebug.sceneManager.appearanceController.getState().background
  )).toBe('#273444');

  const sensorId = await page.evaluate(() => {
    const debug = window.minevisPreviewDebug;
    const id = [...debug.sceneManager.sensors.keys()][0];
    debug.sceneManager.interactionRouter.dispatch('sensor', id, {});
    const scene = debug.sceneManager;
    scene.controls.target.set(0, 0, 0);
    scene.camera.position.set(0, 0, 100);
    scene.camera.lookAt(0, 0, 0);
    scene.controls.update();
    scene.requestRenderBurst(300);
    window.__sceneAppearanceBlankPicks = 0;
    const previous = scene.onBlankPick;
    scene.onBlankPick = (payload) => {
      window.__sceneAppearanceBlankPicks += 1;
      previous?.(payload);
    };
    return id;
  });
  await page.waitForTimeout(120);

  const canvas = page.locator('.runtime-scene > canvas.scene-main-canvas');
  const canvasBox = await canvas.boundingBox();
  await canvas.dispatchEvent('pointerdown', {
    button: 0,
    buttons: 1,
    pointerId: 91,
    clientX: canvasBox.x + canvasBox.width - 32,
    clientY: canvasBox.y + canvasBox.height - 64
  });
  await expect.poll(() => page.evaluate(
    () => window.minevisPreviewDebug.sceneManager.viewHelper.animating
  )).toBe(true);
  await expect.poll(() => page.evaluate(
    () => window.minevisPreviewDebug.sceneManager.viewHelper.animating
  ), { timeout: 3_000 }).toBe(false);
  expect(await page.evaluate(() => window.minevisPreviewDebug.sceneManager.controls.enabled)).toBe(true);
  expect(await page.evaluate(() => window.__sceneAppearanceBlankPicks)).toBe(0);
  expect(await page.evaluate(() => (
    window.minevisPreviewDebug.activeWorkspace.context.get('selectedSensor')
  ))).toBe(sensorId);

  expect(errors).toEqual([]);
});
