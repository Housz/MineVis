import { expect, test } from '@playwright/test';

test('node library stays compact and groups Data before Operators', async ({ page }) => {
  await page.goto('/');

  const picker = page.locator('#node-library-picker');
  const search = picker.locator('.node-library-search');

  await page.locator('#add-data-node').click();
  const compactMetrics = await picker.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const row = element.querySelector('.node-library-result');
    const familyBar = element.querySelector('.node-library-families');
    const results = element.querySelector('.node-library-results');
    return {
      width: rect.width,
      height: rect.height,
      rowHeight: row?.getBoundingClientRect().height || 0,
      rowWhiteSpace: row ? getComputedStyle(row).whiteSpace : '',
      familyScrollbarWidth: familyBar ? getComputedStyle(familyBar).scrollbarWidth : '',
      resultScrollbarWidth: results ? getComputedStyle(results).scrollbarWidth : '',
      familyScrollbarColor: familyBar ? getComputedStyle(familyBar).scrollbarColor : '',
      resultScrollbarColor: results ? getComputedStyle(results).scrollbarColor : ''
    };
  });
  expect(compactMetrics.width).toBeGreaterThanOrEqual(287);
  expect(compactMetrics.width).toBeLessThanOrEqual(289);
  expect(compactMetrics.height).toBeLessThanOrEqual(381);
  expect(compactMetrics.rowHeight).toBeLessThanOrEqual(26.5);
  expect(compactMetrics.rowWhiteSpace).toBe('nowrap');
  expect(compactMetrics.familyScrollbarWidth).toBe(compactMetrics.resultScrollbarWidth);
  expect(compactMetrics.familyScrollbarColor).toBe(compactMetrics.resultScrollbarColor);
  await expect(picker.locator('.node-library-section.kind-data')).toHaveCount(1);
  await expect(picker.locator('.node-library-section.kind-operator')).toHaveCount(0);
  await expect(picker.locator('.node-library-result').first().locator('.node-library-result-families .task-family-chip')).toHaveCount(2);
  await page.keyboard.press('Escape');

  await page.locator('#add-operator-node').click();
  await expect(picker.locator('.node-library-section.kind-data')).toHaveCount(0);
  await expect(picker.locator('.node-library-section.kind-operator')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await page.evaluate(() => {
    const editor = document.querySelector('#editor');
    const layer = editor.querySelector('.node-layer');
    const rect = editor.getBoundingClientRect();
    layer.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + 32,
      clientY: rect.top + 64,
      button: 2
    }));
  });
  await expect(picker).toBeVisible();
  await expect.poll(() => picker.locator('.node-library-section').evaluateAll((sections) => (
    sections.map((section) => section.dataset.kind)
  ))).toEqual(['data', 'operator', 'module']);
  await expect(picker.locator('.node-library-section.kind-data .node-library-category').first())
    .toHaveText('Roadways & Infrastructure');
  await expect(picker.locator('.node-library-section.kind-operator .node-library-category').first())
    .toHaveText('Spatial');

  await search.fill('roadway');
  await expect.poll(() => picker.locator('.node-library-section').evaluateAll((sections) => (
    sections.map((section) => section.dataset.kind)
  ))).toEqual(['data', 'operator']);
  const roadwayKinds = await picker.locator('.node-library-result').evaluateAll((items) => (
    items.map((item) => item.classList.contains('kind-data') ? 'data' : 'operator')
  ));
  const firstOperator = roadwayKinds.indexOf('operator');
  expect(firstOperator).toBeGreaterThan(0);
  expect(roadwayKinds.slice(0, firstOperator).every((kind) => kind === 'data')).toBe(true);
  expect(roadwayKinds.slice(firstOperator).every((kind) => kind === 'operator')).toBe(true);
});

test('unified node library searches task families and keywords without changing graph schema', async ({ page }) => {
  await page.goto('/');

  const dataButton = page.locator('#add-data-node');
  const operatorButton = page.locator('#add-operator-node');
  const picker = page.locator('#node-library-picker');
  const search = picker.locator('.node-library-search');

  await dataButton.click();
  await expect(picker).toBeVisible();
  await expect(dataButton).toHaveAttribute('aria-expanded', 'true');
  await expect(picker.locator('.node-library-family-filter[data-family="PROD"]')).toBeDisabled();
  await expect(picker.locator('.node-library-family-filter[data-family="ROBOT"]')).toBeDisabled();

  await search.fill('methane');
  const methaneResult = picker.locator('[data-type-id="CH4SensorReadingsDataNode"]');
  await expect(methaneResult).toBeVisible();
  await expect(methaneResult).toContainText('Matched: methane');
  const initialCount = await page.evaluate(() => window.minevisGraph.nodes.length);
  await methaneResult.click();
  await expect(picker).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.minevisGraph.nodes.length)).toBe(initialCount + 1);
  await expect(page.locator('.inspector-task-families .task-family-chip[data-family="ENV"]')).toBeVisible();

  await operatorButton.click();
  await picker.locator('.node-library-family-filter[data-family="GEO"]').click();
  await expect(picker.locator('.node-library-result.kind-operator')).toHaveCount(5);
  await expect(picker.locator('.node-library-result.kind-data')).toHaveCount(0);
  await search.fill('section');
  await expect(picker.locator('[data-type-id="GeologicalSectionAnalysisOperator"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();

  const expectedPosition = await page.evaluate(() => {
    const editor = document.querySelector('#editor');
    const layer = editor.querySelector('.node-layer');
    const rect = editor.getBoundingClientRect();
    const clientX = rect.left + 36;
    const clientY = rect.bottom - 36;
    const screen = window.minevisEditor.clientToScreen(clientX, clientY);
    const world = window.minevisEditor.screenToWorld(screen);
    layer.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
      button: 2
    }));
    return world;
  });
  await expect(picker).toBeVisible();
  await search.fill('workspace');
  await picker.locator('[data-type-id="ModuleNode"]').click();
  const createdModule = await page.evaluate(() => {
    const node = window.minevisGraph.nodes.at(-1);
    return { typeId: node.typeId, position: node.position };
  });
  expect(createdModule.typeId).toBe('ModuleNode');
  expect(Math.abs(createdModule.position.x - expectedPosition.x)).toBeLessThan(0.01);
  expect(Math.abs(createdModule.position.y - expectedPosition.y)).toBeLessThan(0.01);

  const serialized = await page.evaluate(() => JSON.parse(window.minevisGraph.serialize()));
  serialized.nodes.forEach((node) => {
    expect(node).not.toHaveProperty('discovery');
    expect(node).not.toHaveProperty('taskFamilies');
    expect(node).not.toHaveProperty('keywords');
  });
});

test('the node library supports keyboard navigation and Inspector classification', async ({ page }) => {
  await page.goto('/');
  await page.locator('#add-operator-node').click();
  const picker = page.locator('#node-library-picker');
  const search = picker.locator('.node-library-search');
  await search.fill('fault-proximity');
  await expect(picker.locator('[data-type-id="RoadwayGeologyRelationshipAnalysisOperator"]')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  await expect(page.locator('.inspector-task-families .task-family-chip[data-family="GEO"]')).toBeVisible();
  await expect(page.locator('.inspector-task-families .task-family-chip[data-family="INFRA"]')).toBeVisible();
});
