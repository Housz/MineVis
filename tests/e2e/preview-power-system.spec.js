import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const graph = JSON.parse(
  fs.readFileSync(path.resolve('src/presets/graphs/Power_System_Analysis.json'), 'utf8')
);

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => {
    const value = message.text();
    if (
      message.type() === 'error' ||
      (message.type() === 'warning' && /Shared context key|Maximum call stack|Can't get DOM width or height|Blocked aria-hidden|ECharts/i.test(value))
    ) {
      if (!/WebSocket connection to .*\?token=.* failed/i.test(value)) errors.push(value);
    }
  });
  return errors;
}

async function openPowerWorkspace(page) {
  await page.addInitScript((document) => {
    localStorage.setItem('minevis.graph', JSON.stringify(document));
    Object.keys(localStorage)
      .filter((key) => key.startsWith('minevis.preview.layout.'))
      .forEach((key) => localStorage.removeItem(key));
  }, graph);
  await page.goto('/preview.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(
    () => page.evaluate(() => Boolean(window.minevisPreviewDebug?.loadingMetrics?.ready)),
    { timeout: 180_000 }
  ).toBe(true);
  await expect(page.locator('.preview-loading-overlay')).toHaveCount(0);
}

async function powerFunctionId(page, typeId) {
  const id = await page.evaluate((targetTypeId) => (
    window.minevisPreviewDebug.activeWorkspace.functions.find(
      (item) => item.operator?.nodeModel?.typeId === targetTypeId
    )?.id || null
  ), typeId);
  expect(id).toBeTruthy();
  return id;
}

test('Power System workspace executes MATPOWER Dataset closure in a pure 2D topology workspace', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  await openPowerWorkspace(page);

  await expect(page.locator('.minevis-dock-tab').filter({ hasText: 'Main Scene' })).toHaveCount(0);
  await expect(page.locator('.scene-main-canvas')).not.toBeVisible();
  await expect(page.locator('.minevis-dock-tab').filter({ hasText: 'Power Network Topology' })).toHaveCount(1);
  await expect(page.locator('.power-network-svg')).toBeVisible();
  await expect(page.locator('.power-network-svg .power-bus')).toHaveCount(30);
  await expect(page.locator('.power-network-svg .power-branch')).toHaveCount(41);

  const sourceState = await page.evaluate(() => {
    const debug = window.minevisPreviewDebug;
    const datasets = [...debug.dataOutputs.values()].map((result) => result?.dataset).filter(Boolean);
    const network = datasets.find((dataset) => dataset.type === 'PowerNetworkDataset');
    const operating = datasets.find((dataset) => dataset.type === 'PowerOperatingStateDataset');
    return {
      functions: debug.activeWorkspace.functions.length,
      buses: network?.listBuses().length || 0,
      branches: network?.listBranches().length || 0,
      generators: network?.listGenerators().length || 0,
      graphTemplates: Object.values(network?.templates || {}).map((template) => template.type || template.kind).sort(),
      totalPd: operating?.getTotalLoad().pd || 0,
      hasMainSceneContribution: Boolean(debug.contributionRegistry.get('minevis:main-scene')),
      layoutValid: debug.layoutService.validateLayout({ geometry: false }).valid
    };
  });
  expect(sourceState).toMatchObject({
    functions: 3,
    buses: 30,
    branches: 41,
    generators: 6,
    hasMainSceneContribution: false,
    layoutValid: true
  });
  expect(sourceState.graphTemplates).not.toContain('Geometry');
  expect(sourceState.totalPd).toBeGreaterThan(100);

  await page.locator('.power-branch[data-branch-id="BR_010"] .power-branch-hit').click({ force: true });
  await expect.poll(() => page.evaluate(() => (
    window.minevisPreviewDebug.activeWorkspace.context.get('selectedPowerBranch')
  ))).toBe('BR_010');

  const scenarioId = await powerFunctionId(page, 'PowerFlowScenarioAnalysisOperator');
  expect(await page.evaluate((id) => window.minevisPreviewDebug.toggleFunction(id), scenarioId)).toBe(true);
  await page.evaluate((id) => window.minevisPreviewDebug.focusFunction(id), scenarioId);
  await expect.poll(() => page.evaluate(() => {
    const fn = window.minevisPreviewDebug.activeWorkspace.functions.find(
      (item) => item.operator?.nodeModel?.typeId === 'PowerFlowScenarioAnalysisOperator'
    );
    return fn?.operator?.flowState?.revision || 0;
  }), { timeout: 30_000 }).toBeGreaterThan(0);

  await page.locator('.power-use-selected').click();
  await expect(page.locator('.power-outage-branch')).toHaveValue('BR_010');
  await page.locator('.power-load-scale').evaluate((element) => {
    element.value = '1.5';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.locator('.power-run-scenario').click();
  await expect.poll(() => page.evaluate(() => (
    window.minevisPreviewDebug.activeWorkspace.context.get('activePowerScenario')
  )), { timeout: 30_000 }).toMatchObject({
    loadScale: 1.5,
    outageBranchId: 'BR_010',
    executionMode: 'precomputed'
  });

  const distributionId = await powerFunctionId(page, 'PowerFlowDistributionAnalysisOperator');
  expect(await page.evaluate((id) => window.minevisPreviewDebug.toggleFunction(id), distributionId)).toBe(true);
  await page.evaluate((id) => window.minevisPreviewDebug.focusFunction(id), distributionId);
  await expect.poll(() => page.evaluate(() => {
    const fn = window.minevisPreviewDebug.activeWorkspace.functions.find(
      (item) => item.operator?.nodeModel?.typeId === 'PowerFlowDistributionAnalysisOperator'
    );
    return fn?.operator?.flowState?.revision || 0;
  }), { timeout: 30_000 }).toBeGreaterThan(1);

  const closure = await page.evaluate(() => {
    const debug = window.minevisPreviewDebug;
    const scenario = debug.activeWorkspace.functions.find(
      (item) => item.operator?.nodeModel?.typeId === 'PowerFlowScenarioAnalysisOperator'
    ).operator;
    const distribution = debug.activeWorkspace.functions.find(
      (item) => item.operator?.nodeModel?.typeId === 'PowerFlowDistributionAnalysisOperator'
    ).operator;
    const active = distribution.flowState.active;
    return {
      sameDataset: scenario.flowState === distribution.flowState,
      revision: distribution.flowState.revision,
      minimumVm: active.summary.minimumVm,
      maximumLoading: active.summary.maximumLoadingRatio,
      outageStatus: distribution.flowState.getBranchState('BR_010', 'active').status,
      selectedBranch: debug.activeWorkspace.context.get('selectedPowerBranch'),
      violations: distribution.flowState.getViolations('active').loading.length,
      contributionCount: debug.contributionRegistry.list()
        .filter((item) => item.objectSystem?.toLowerCase?.().includes('power')).length,
      mainSceneCount: debug.contributionRegistry.list()
        .filter((item) => item.id === 'minevis:main-scene').length,
      layoutValid: debug.layoutService.validateLayout({ geometry: false }).valid
    };
  });
  expect(closure.sameDataset).toBe(true);
  expect(closure.revision).toBeGreaterThan(1);
  expect(closure.minimumVm).toBeCloseTo(0.7497, 3);
  expect(closure.maximumLoading).toBeGreaterThan(1);
  expect(closure.outageStatus).toBe(0);
  expect(closure.selectedBranch).toBe('BR_010');
  expect(closure.violations).toBeGreaterThan(0);
  expect(closure.contributionCount).toBeGreaterThan(10);
  expect(closure.mainSceneCount).toBe(0);
  expect(closure.layoutValid).toBe(true);

  const controlState = await page.evaluate(() => {
    const debug = window.minevisPreviewDebug;
    const fn = debug.activeWorkspace.functions.find(
      (item) => item.operator?.nodeModel?.typeId === 'PowerFlowDistributionAnalysisOperator'
    );
    const item = debug.contributionRegistry.list().find(
      (candidate) => candidate.ownerFunctionId === fn.id && candidate.semanticRole === 'control'
    );
    const record = item ? debug.layoutService.getRecord(item.id) : null;
    return {
      functionId: fn.id,
      focusedFunctionId: debug.contributionRegistry.focusedFunctionId,
      contributionId: item?.id || null,
      effectiveVisible: item?.effectiveVisible,
      connected: Boolean(fn.operator.controlPanel?.isConnected),
      open: record?.open,
      active: record?.active,
      hasDockPanel: Boolean(record?.dockPanel),
      parentClass: fn.operator.controlPanel?.parentElement?.className || null
    };
  });
  expect(controlState.connected, JSON.stringify(controlState)).toBe(true);
  await page.locator('.power-comparison-mode').selectOption('side-by-side');
  await expect(page.locator('.power-flow-view .power-network-svg:visible')).toHaveCount(2);
  await expect(page.locator('.power-flow-view .power-branch[data-branch-id="BR_010"].selected')).toHaveCount(2);
  await page.locator('.minevis-dock-tab').filter({ hasText: 'MATPOWER Solver Status' }).click();
  await expect(page.locator('.power-solver-status-content'))
    .toContainText('Precomputed MATPOWER Result');
  await page.screenshot({ path: testInfo.outputPath('power-system-ready.png'), fullPage: true });
  expect(errors).toEqual([]);
});

