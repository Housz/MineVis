import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const PRESET_FILES = [
  'Emergency_Response.json',
  'Environmental_Monitoring.json',
  'Geological Analysis.json',
  'Urban_Energy_Analysis.json',
  'Urban_Microclimate_Simulation.json',
  'Urban_Mobility_Climate_Analysis.json',
  'Ventilation_Analysis.json'
];

const presets = Object.fromEntries(PRESET_FILES.map((name) => [
  name,
  JSON.parse(fs.readFileSync(path.resolve('src/presets/graphs', name), 'utf8'))
]));

function collectErrors(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.stack || error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (
      message.type() === 'error' ||
      (message.type() === 'warning' && /Shared context key|Maximum call stack|Can't get DOM width or height|Blocked aria-hidden|ECharts/i.test(text))
    ) {
      if (!/WebSocket connection to .*\?token=.* failed/i.test(text)) errors.push(text);
    }
  });
  return errors;
}

async function openPreset(page, graph) {
  await page.addInitScript((document) => {
    localStorage.setItem('minevis.graph', JSON.stringify(document));
    Object.keys(localStorage)
      .filter((key) => key.startsWith('minevis.preview.layout.'))
      .forEach((key) => localStorage.removeItem(key));
    window.__minevisHeartbeat = 0;
    window.setInterval(() => { window.__minevisHeartbeat += 1; }, 50);
    window.__minevisLongTasks = [];
    try {
      new PerformanceObserver((list) => {
        list.getEntries().forEach((entry) => window.__minevisLongTasks.push({
          startTime: entry.startTime,
          duration: entry.duration,
          name: entry.name
        }));
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      // Long Task API is optional in browser test environments.
    }
  }, graph);
  await page.goto('/preview.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(
    () => page.evaluate(() => Boolean(window.minevisPreviewDebug?.loadingMetrics?.ready)),
    { timeout: 180_000 }
  ).toBe(true);
  await expect(page.locator('.preview-loading-overlay')).toHaveCount(0);
}

async function expectWorkspaceHealthy(page, graph) {
  const expectedFunctions = graph.nodes.filter((node) => node.kind === 'operator').length;
  const expectedDataNodes = graph.nodes.filter((node) => node.kind === 'data').length;
  const state = await page.evaluate(() => {
    const debug = window.minevisPreviewDebug;
    const sceneRect = debug.sceneManager.renderer.domElement.getBoundingClientRect();
    const sceneInventory = debug.sceneManager.scene.children.map((root) => {
      let meshes = 0;
      let visibleMeshes = 0;
      let triangles = 0;
      root.traverse?.((item) => {
        if (!item.isMesh && !item.isLine && !item.isSprite) return;
        meshes += 1;
        if (!item.visible) return;
        visibleMeshes += 1;
        const geometry = item.geometry;
        triangles += Math.floor((geometry?.index?.count || geometry?.attributes?.position?.count || 0) / 3);
      });
      return { name: root.name || root.type, visible: root.visible, meshes, visibleMeshes, triangles };
    });
    return {
      functionCount: debug.activeWorkspace?.functions?.filter((fn) => !fn.placeholder).length || 0,
      enabledCount: debug.activeWorkspace?.functions?.filter((fn) => fn.enabled).length || 0,
      functionErrors: debug.activeWorkspace?.functions?.filter((fn) => fn.error).map((fn) => fn.error) || [],
      dataNodeCount: debug.loadingMetrics.dataNodes.length,
      invalidData: [...debug.dataOutputs.entries()]
        .filter(([, result]) => result?.dataset?.validation?.valid === false)
        .map(([nodeId, result]) => ({
          nodeId,
          type: result?.dataset?.type || null,
          errors: result?.dataset?.validation?.errors || []
        })),
      totalDurationMs: debug.loadingMetrics.totalDurationMs,
      loadingMetrics: {
        dataDurationMs: debug.loadingMetrics.dataDurationMs,
        compileDurationMs: debug.loadingMetrics.compileDurationMs,
        servicesDurationMs: debug.loadingMetrics.layoutServiceReadyAt - debug.loadingMetrics.servicesStartedAt,
        initialFunctionDurationMs: debug.loadingMetrics.initialFunctionDurationMs,
        dataNodes: debug.loadingMetrics.dataNodes,
        semanticStages: [...debug.dataOutputs.entries()].map(([nodeId, result]) => ({
          nodeId,
          stages: Object.fromEntries(Object.entries(result?.dataset?.semanticization?.stages || {}).map(([key, stage]) => [key, {
            status: stage.status,
            durationMs: stage.durationMs || 0
          }]))
        }))
      },
      heartbeat: window.__minevisHeartbeat,
      longTasks: window.__minevisLongTasks || [],
      maxLongTask: Math.max(0, ...(window.__minevisLongTasks || []).map((entry) => entry.duration)),
      contributionCount: debug.contributionRegistry.list().length,
      scenePerformance: debug.sceneManager.performanceStats,
      sceneInventory,
      functionPerformance: (debug.activeWorkspace?.functions || []).map((fn) => ({
        typeId: fn.operator?.typeId || fn.typeId || fn.label,
        label: fn.label,
        enabled: fn.enabled,
        attachMs: fn.lastAttachDurationMs || 0,
        phases: fn.operator?.performancePhases || []
      })),
      layout: debug.layoutService.validateLayout({ geometry: false }),
      sceneRect: { width: sceneRect.width, height: sceneRect.height }
    };
  });
  expect(state.functionCount).toBe(expectedFunctions);
  expect(state.enabledCount).toBeGreaterThanOrEqual(1);
  expect(state.functionErrors).toEqual([]);
  expect(state.dataNodeCount).toBe(expectedDataNodes);
  expect(state.invalidData).toEqual([]);
  expect(state.totalDurationMs).toBeGreaterThan(0);
  expect(state.heartbeat).toBeGreaterThan(0);
  expect(state.contributionCount).toBeGreaterThan(0);
  expect(state.layout.valid).toBe(true);
  expect(state.sceneRect.width).toBeGreaterThan(100);
  expect(state.sceneRect.height).toBeGreaterThan(100);
  return state;
}

async function cycleFunction(page, index = 0) {
  const id = await page.evaluate((targetIndex) => (
    window.minevisPreviewDebug.activeWorkspace.functions.filter((fn) => !fn.placeholder)[targetIndex]?.id
  ), index);
  expect(id).toBeTruthy();
  const initiallyEnabled = await page.evaluate((functionId) => (
    window.minevisPreviewDebug.activeWorkspace.functions.find((fn) => fn.id === functionId)?.enabled
  ), id);
  if (initiallyEnabled) {
    const disabled = await page.evaluate((functionId) => window.minevisPreviewDebug.toggleFunction(functionId), id);
    expect(disabled).toBe(false);
  }
  const enabled = await page.evaluate((functionId) => window.minevisPreviewDebug.toggleFunction(functionId), id);
  expect(enabled).toBe(true);
  const functionState = await page.evaluate((functionId) => {
    const fn = window.minevisPreviewDebug.activeWorkspace.functions.find((item) => item.id === functionId);
    return { enabled: fn?.enabled, loading: fn?.loading, error: fn?.error, attachMs: fn?.lastAttachDurationMs };
  }, id);
  expect(functionState).toMatchObject({ enabled: true, loading: false, error: null });
  expect(functionState.attachMs).toBeGreaterThan(0);
  return id;
}

async function projectPickableSensor(page) {
  return page.evaluate(() => {
    const sceneManager = window.minevisPreviewDebug.sceneManager;
    const canvas = sceneManager.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    for (const sensor of sceneManager.sensors.values()) {
      const world = sensor.getWorldPosition(sensor.position.clone());
      const point = world.project(sceneManager.camera);
      const x = rect.left + ((point.x + 1) * 0.5 * rect.width);
      const y = rect.top + ((1 - point.y) * 0.5 * rect.height);
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
      if (document.elementFromPoint(x, y) !== canvas) continue;
      return { id: sensor.userData.sensorID, x, y };
    }
    return null;
  });
}

async function waitForSceneCamera(page) {
  await expect.poll(() => page.evaluate(() => (
    Boolean(window.minevisPreviewDebug?.sceneManager?.focusAnimationFrame)
  ))).toBe(false);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => (
    requestAnimationFrame(resolve)
  ))));
}

test.describe('representative Preview presets', () => {
  test.setTimeout(300_000);

  test('Environmental Monitoring survives Function restart and keeps real 3D sensor pick', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await openPreset(page, presets['Environmental_Monitoring.json']);
    const metrics = await expectWorkspaceHealthy(page, presets['Environmental_Monitoring.json']);
    expect(metrics.contributionCount).toBeLessThan(24);
    await cycleFunction(page, 0);
    await waitForSceneCamera(page);
    const pick = await projectPickableSensor(page);
    expect(pick).toBeTruthy();
    await page.mouse.click(pick.x, pick.y);
    await expect.poll(() => page.evaluate(() => window.minevisPreviewDebug.sceneManager.selected?.userData?.sensorID)).toBe(pick.id);
    await expect(page.locator('.minevis-dock-tab').filter({ hasText: 'Sensor Trend Chart' })).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath('environmental-ready.png') });
    console.log('Environmental metrics', JSON.stringify(metrics, null, 2));
    expect(errors).toEqual([]);
  });

  test('Ventilation Analysis survives Function restart and routes branch selection', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await openPreset(page, presets['Ventilation_Analysis.json']);
    const metrics = await expectWorkspaceHealthy(page, presets['Ventilation_Analysis.json']);
    expect(Math.max(0, ...metrics.scenePerformance.renderSamples.map((sample) => sample.calls || 0))).toBeLessThan(64);
    expect(metrics.sceneInventory.find((root) => root.name === 'ventilation-overlay')?.visibleMeshes || 0).toBeLessThan(32);
    const functionId = await cycleFunction(page, 0);
    await page.evaluate((id) => window.minevisPreviewDebug.focusFunction(id), functionId);
    const branchId = await page.evaluate(() => [...window.minevisPreviewDebug.sceneManager.ventilationPickBranches.keys()][0]);
    expect(branchId).toBeTruthy();
    expect(await page.evaluate((id) => window.minevisPreviewDebug.sceneManager.interactionRouter.dispatch('ventilation-branch', id, {}), branchId)).toBe(true);
    await expect.poll(() => page.evaluate(() => window.minevisPreviewDebug.activeWorkspace.context.get('selectedBranch'))).toBe(branchId);
    await page.screenshot({ path: testInfo.outputPath('ventilation-ready.png') });
    console.log('Ventilation metrics', JSON.stringify(metrics, null, 2));
    expect(errors).toEqual([]);
  });

  test('Emergency Response survives Function restart and keeps response objects interactive', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await openPreset(page, presets['Emergency_Response.json']);
    const metrics = await expectWorkspaceHealthy(page, presets['Emergency_Response.json']);
    const functionId = await cycleFunction(page, 0);
    await page.evaluate((id) => window.minevisPreviewDebug.focusFunction(id), functionId);
    const emergencyState = await page.evaluate(() => ({
      routeObjects: window.minevisPreviewDebug.sceneManager.routeObjects.size,
      people: window.minevisPreviewDebug.activeWorkspace.context.get('selectedPerson'),
      functionErrors: window.minevisPreviewDebug.activeWorkspace.functions.filter((fn) => fn.error).length
    }));
    expect(emergencyState.routeObjects).toBeGreaterThan(0);
    expect(emergencyState.functionErrors).toBe(0);
    const personPick = await page.evaluate(() => {
      const sceneManager = window.minevisPreviewDebug.sceneManager;
      const mesh = sceneManager.routeGroup.getObjectByName('person-markers');
      const canvas = sceneManager.renderer.domElement;
      if (!mesh?.instanceMatrix?.array?.length) return null;
      const matrix = mesh.instanceMatrix.array;
      const world = mesh.position.clone()
        .set(matrix[12], matrix[13], matrix[14])
        .applyMatrix4(mesh.matrixWorld)
        .project(sceneManager.camera);
      const rect = canvas.getBoundingClientRect();
      return {
        id: mesh.userData.emergencyInstances?.[0]?.id,
        x: rect.left + ((world.x + 1) * 0.5 * rect.width),
        y: rect.top + ((1 - world.y) * 0.5 * rect.height)
      };
    });
    expect(personPick?.id).toBeTruthy();
    await page.mouse.click(personPick.x, personPick.y);
    await expect.poll(() => page.evaluate(() => (
      window.minevisPreviewDebug.activeWorkspace.context.get('selectedPerson')
    ))).toBe(personPick.id);
    await page.screenshot({ path: testInfo.outputPath('emergency-ready.png') });
    console.log('Emergency metrics', JSON.stringify(metrics, null, 2));
    expect(errors).toEqual([]);
  });

  test('Geological Analysis loads large data responsively and all Functions can attach', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    await openPreset(page, presets['Geological Analysis.json']);
    const metrics = await expectWorkspaceHealthy(page, presets['Geological Analysis.json']);
    expect(metrics.maxLongTask).toBeLessThan(1_000);
    await cycleFunction(page, 0);
    const functionIds = await page.evaluate(() => window.minevisPreviewDebug.activeWorkspace.functions
      .filter((fn) => !fn.placeholder)
      .map((fn) => fn.id));
    for (const id of functionIds.slice(1)) {
      const enabled = await page.evaluate((functionId) => window.minevisPreviewDebug.activeWorkspace.functions.find((fn) => fn.id === functionId)?.enabled, id);
      if (!enabled) {
        const attached = await page.evaluate((functionId) => window.minevisPreviewDebug.toggleFunction(functionId), id);
        expect(attached).toBe(true);
      }
    }
    const geologyState = await page.evaluate(() => ({
      functionErrors: window.minevisPreviewDebug.activeWorkspace.functions.filter((fn) => fn.error).map((fn) => fn.error),
      geologicalOwners: window.minevisPreviewDebug.sceneManager.geologyPickSources.size,
      contributionCount: window.minevisPreviewDebug.contributionRegistry.list().length
    }));
    expect(geologyState.functionErrors).toEqual([]);
    expect(geologyState.geologicalOwners).toBeGreaterThan(0);
    expect(geologyState.contributionCount).toBeGreaterThan(8);
    await page.screenshot({ path: testInfo.outputPath('geology-ready.png') });
    console.log('Geology metrics', JSON.stringify(metrics, null, 2));
    expect(errors).toEqual([]);
  });

  test('Urban Energy Analysis loads real Kalasatama assets and coordinates all Functions', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    const graph = presets['Urban_Energy_Analysis.json'];
    await openPreset(page, graph);
    const metrics = await expectWorkspaceHealthy(page, graph);
    const baseline = await page.evaluate(() => {
      const debug = window.minevisPreviewDebug;
      const datasets = [...debug.dataOutputs.values()].map((result) => result?.dataset).filter(Boolean);
      const building = datasets.find((dataset) => dataset.type === 'UrbanBuildingDataset');
      const profile = datasets.find((dataset) => dataset.type === 'BuildingEnergyProfileDataset');
      const consumption = datasets.find((dataset) => dataset.type === 'MeasuredBuildingConsumptionDataset');
      const projection = datasets.find((dataset) => dataset.type === 'BuildingHeatingDemandProjectionDataset');
      const active = debug.activeWorkspace.functions.find((fn) => fn.enabled)?.operator;
      return {
        buildingCount: building?.listBuildings?.().length || 0,
        profileCount: profile?.profiles?.length || 0,
        consumptionCount: consumption?.listBuildingIds?.().length || 0,
        projectionCount: projection?.listBuildingIds?.().length || 0,
        featurePickSources: debug.sceneManager.featurePickSources.size,
        layerFeatureCount: active?.layer?.featureCount || 0,
        activeType: active?.nodeModel?.typeId || null
      };
    });
    expect(baseline).toMatchObject({
      buildingCount: 2919,
      profileCount: 2605,
      consumptionCount: 46,
      projectionCount: 1713,
      activeType: 'BuildingEnergyMappingOperator',
      layerFeatureCount: 2919
    });
    expect(baseline.featurePickSources).toBeGreaterThan(0);

    await page.waitForTimeout(650);
    const pick = await page.evaluate(() => {
      const sceneManager = window.minevisPreviewDebug.sceneManager;
      const canvas = sceneManager.renderer.domElement;
      const rect = canvas.getBoundingClientRect();
      const samples = [];
      for (let iy = 1; iy <= 9; iy += 1) {
        for (let ix = 1; ix <= 9; ix += 1) {
          samples.push([ix / 10, iy / 10]);
        }
      }
      for (const [rx, ry] of samples) {
        const x = rect.left + rect.width * rx;
        const y = rect.top + rect.height * ry;
        if (document.elementFromPoint(x, y) !== canvas) continue;
        sceneManager.mouse.set(rx * 2 - 1, -(ry * 2 - 1));
        sceneManager.raycaster.setFromCamera(sceneManager.mouse, sceneManager.camera);
        const candidate = sceneManager.pickFeatureObject();
        if (candidate?.entity?.id) return { id: candidate.entity.id, x, y };
      }
      return null;
    });
    expect(pick).toBeTruthy();
    await page.mouse.click(pick.x, pick.y);
    await expect.poll(() => page.evaluate(() => (
      window.minevisPreviewDebug.activeWorkspace.context.get('selectedUrbanBuilding')
    ))).toBe(pick.id);

    const functionIds = await page.evaluate(() => window.minevisPreviewDebug.activeWorkspace.functions
      .filter((fn) => !fn.placeholder).map((fn) => fn.id));
    for (const id of functionIds.slice(1)) {
      expect(await page.evaluate((functionId) => window.minevisPreviewDebug.toggleFunction(functionId), id)).toBe(true);
      await page.evaluate((functionId) => window.minevisPreviewDebug.focusFunction(functionId), id);
      await expect.poll(() => page.evaluate((functionId) => {
        const fn = window.minevisPreviewDebug.activeWorkspace.functions.find((item) => item.id === functionId);
        return { enabled: fn?.enabled, loading: fn?.loading, error: fn?.error || null };
      }, id)).toEqual({ enabled: true, loading: false, error: null });
    }

    const coordinated = await page.evaluate(() => {
      const debug = window.minevisPreviewDebug;
      const functions = debug.activeWorkspace.functions.filter((fn) => !fn.placeholder);
      const consumptionFn = functions.find((fn) => fn.operator?.nodeModel?.typeId === 'BuildingConsumptionTrendAnalysisOperator');
      const projectionFn = functions.find((fn) => fn.operator?.nodeModel?.typeId === 'HeatingDemandProjectionAnalysisOperator');
      const consumptionId = consumptionFn.operator.inputs.consumption.listBuildingIds()[0];
      consumptionFn.operator.selectionController.replace(consumptionId);
      projectionFn.operator.updateSelectionViews(projectionFn.operator.selectionController.getState());
      return {
        contextSelection: debug.activeWorkspace.context.get('selectedUrbanBuilding'),
        selectionSet: debug.activeWorkspace.context.get('selectionSet'),
        consumptionSeries: consumptionFn.operator.chartView.model.series.length,
        projectionAnnualSeries: projectionFn.operator.annualChart.model.series.length,
        projectionMonthlySeries: projectionFn.operator.monthlyChart.model.series.length,
        contributionCount: debug.contributionRegistry.list().length,
        functionErrors: functions.filter((fn) => fn.error).map((fn) => fn.error)
      };
    });
    expect(coordinated.contextSelection).toBe(coordinated.selectionSet.primaryId);
    expect(coordinated.selectionSet.type).toBe('urbanBuilding');
    expect(coordinated.consumptionSeries).toBe(1);
    expect(coordinated.projectionAnnualSeries).toBe(1);
    expect(coordinated.projectionMonthlySeries).toBe(1);
    expect(coordinated.contributionCount).toBeGreaterThan(12);
    expect(coordinated.functionErrors).toEqual([]);
    expect(metrics.maxLongTask).toBeLessThan(2_000);
    await page.screenshot({ path: testInfo.outputPath('urban-energy-ready.png') });
    expect(errors).toEqual([]);
  });

  test('Urban Mobility and Climate executes the Network Condition Dataset closure', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    const graph = presets['Urban_Mobility_Climate_Analysis.json'];
    await openPreset(page, graph);
    const metrics = await expectWorkspaceHealthy(page, graph);
    const baseline = await page.evaluate(() => {
      const debug = window.minevisPreviewDebug;
      const datasets = [...debug.dataOutputs.values()].map((result) => result?.dataset).filter(Boolean);
      const network = datasets.find((dataset) => dataset.type === 'UrbanMobilityNetworkDataset');
      const projection = datasets.find((dataset) => dataset.type === 'UrbanClimateProjectionDataset');
      const overview = debug.activeWorkspace.functions.find((fn) => fn.enabled)?.operator;
      return {
        nodes: network?.listNodes?.().length || 0,
        edges: network?.listEdges?.().length || 0,
        components: network?.getConnectedComponents?.('walking').length || 0,
        modelCases: projection?.listModelCases?.().length || 0,
        variables: projection?.listVariables?.().length || 0,
        mapSpatialBuckets: overview?.mapView?.spatialIndex?.size || 0,
        mapUsesPath2d: Boolean(overview?.mapView?.basePath)
      };
    });
    expect(baseline).toMatchObject({
      nodes: 76835,
      edges: 110884,
      components: 209,
      modelCases: 4,
      variables: 7,
      mapUsesPath2d: true
    });
    expect(baseline.mapSpatialBuckets).toBeGreaterThan(100);

    const functionIds = await page.evaluate(() => Object.fromEntries(
      window.minevisPreviewDebug.activeWorkspace.functions
        .filter((fn) => !fn.placeholder)
        .map((fn) => [fn.operator.nodeModel.typeId, fn.id])
    ));
    for (const typeId of [
      'WinterMobilityConditionAnalysisOperator',
      'UrbanRouteAndReachabilityAnalysisOperator',
      'UrbanClimateProjectionAnalysisOperator'
    ]) {
      const id = functionIds[typeId];
      const enabled = await page.evaluate((functionId) => (
        window.minevisPreviewDebug.activeWorkspace.functions.find((fn) => fn.id === functionId)?.enabled
      ), id);
      if (!enabled) expect(await page.evaluate(
        (functionId) => window.minevisPreviewDebug.toggleFunction(functionId), id
      )).toBe(true);
    }

    await expect.poll(() => page.evaluate(() => {
      const fn = window.minevisPreviewDebug.activeWorkspace.functions.find(
        (item) => item.operator?.nodeModel?.typeId === 'WinterMobilityConditionAnalysisOperator'
      );
      return fn?.operator?.conditionDataset?.revision || 0;
    }), { timeout: 120_000 }).toBeGreaterThan(0);

    const closure = await page.evaluate(async () => {
      const functions = window.minevisPreviewDebug.activeWorkspace.functions.filter((fn) => !fn.placeholder);
      const winter = functions.find((fn) => fn.operator.nodeModel.typeId === 'WinterMobilityConditionAnalysisOperator').operator;
      const route = functions.find((fn) => fn.operator.nodeModel.typeId === 'UrbanRouteAndReachabilityAnalysisOperator').operator;
      const climate = functions.find((fn) => fn.operator.nodeModel.typeId === 'UrbanClimateProjectionAnalysisOperator').operator;
      const network = route.inputs.network;
      const adjacency = network.getAdjacency('walking');
      const startEntry = [...adjacency.entries()].find(([, links]) => links.length);
      let current = startEntry[0];
      const start = current;
      const seen = new Set([current]);
      for (let index = 0; index < 24; index += 1) {
        const next = (adjacency.get(current) || []).find((item) => !seen.has(item.to))
          || (adjacency.get(current) || [])[0];
        if (!next) break;
        current = next.to;
        seen.add(current);
      }
      route.startNodeId = start;
      route.endNodeId = current;
      await route.recompute();
      return {
        conditionRows: winter.conditionDataset.listRows().length,
        conditionValid: winter.conditionDataset.validation.valid,
        conditionRevision: winter.conditionDataset.revision,
        routeConditionRevision: route.conditionDataset?.revision || 0,
        baselineRoute: route.routeResult?.baselineIds?.length || 0,
        reachableEdges: route.routeResult?.reachableIds?.length || 0,
        climateCells: climate.inputs.projection.getGeometrySupport().cellCount,
        functionErrors: functions.filter((fn) => fn.error).map((fn) => fn.error)
      };
    });
    expect(closure).toMatchObject({
      conditionRows: 110884,
      conditionValid: true,
      climateCells: 5191,
      functionErrors: []
    });
    expect(closure.conditionRevision).toBeGreaterThan(0);
    expect(closure.routeConditionRevision).toBe(closure.conditionRevision);
    expect(closure.baselineRoute).toBeGreaterThan(0);
    expect(closure.reachableEdges).toBeGreaterThan(0);
    expect(metrics.maxLongTask).toBeLessThan(5_000);
    await page.screenshot({ path: testInfo.outputPath('urban-mobility-climate-ready.png') });
    expect(errors).toEqual([]);
  });

  test('Urban Microclimate loads surface and air fields and renders wind glyphs', async ({ page }, testInfo) => {
    const errors = collectErrors(page);
    const graph = presets['Urban_Microclimate_Simulation.json'];
    await openPreset(page, graph);
    const metrics = await expectWorkspaceHealthy(page, graph);
    const baseline = await page.evaluate(() => {
      const debug = window.minevisPreviewDebug;
      const dataset = [...debug.dataOutputs.values()].map((result) => result?.dataset)
        .find((item) => item?.type === 'UrbanMicroclimateSimulationDataset');
      const operator = debug.activeWorkspace.functions.find((fn) => fn.enabled)?.operator;
      return {
        timesteps: dataset?.listTimesteps?.().length || 0,
        surfaceVariables: dataset?.listVariables?.({ support: 'surface' }).length || 0,
        airVariables: dataset?.listVariables?.({ support: 'air' }).length || 0,
        surfaceCells: operator?.layer?.surfaceGeometryData?.cellCount || 0,
        airCells: operator?.layer?.airGeometryData?.cellCount || 0,
        activeVariable: operator?.currentField?.variableId || null
      };
    });
    expect(baseline).toMatchObject({
      timesteps: 23,
      surfaceVariables: 5,
      airVariables: 3,
      surfaceCells: 22137,
      airCells: 144717,
      activeVariable: 'surfaceTemperatureC'
    });

    await page.evaluate(() => {
      const operator = window.minevisPreviewDebug.activeWorkspace.functions.find((fn) => fn.enabled).operator;
      operator.params.support = 'air';
      operator.controls.support.value = 'air';
      operator.populateVariables();
      operator.params.activeVariable = 'windVector';
      operator.controls.variable.value = 'windVector';
      operator.controls.view.value = 'wind';
      operator.readControlsAndUpdate();
    });
    await expect.poll(() => page.evaluate(() => {
      const operator = window.minevisPreviewDebug.activeWorkspace.functions.find((fn) => fn.enabled).operator;
      return {
        variable: operator.currentField?.variableId || null,
        components: operator.currentField?.components || 0,
        windSegments: operator.layer?.windLines?.geometry?.attributes?.position?.count || 0,
        cacheSteps: operator.inputs.simulation.cacheSteps.length
      };
    }), { timeout: 60_000 }).toMatchObject({
      variable: 'windVector',
      components: 3
    });
    const windState = await page.evaluate(() => {
      const operator = window.minevisPreviewDebug.activeWorkspace.functions.find((fn) => fn.enabled).operator;
      return {
        windSegments: operator.layer.windLines?.geometry?.attributes?.position?.count || 0,
        airSamples: operator.layer.airCellIndices.length,
        cacheSteps: operator.inputs.simulation.cacheSteps.length,
        status: operator.controlPanel.querySelector('.micro-status span')?.textContent || ''
      };
    });
    expect(windState.windSegments).toBeGreaterThan(0);
    expect(windState.airSamples).toBeLessThanOrEqual(5_000);
    expect(windState.cacheSteps).toBeLessThanOrEqual(3);
    expect(windState.status).toContain('Ready');
    expect(metrics.maxLongTask).toBeLessThan(5_000);
    await page.screenshot({ path: testInfo.outputPath('urban-microclimate-ready.png') });
    expect(errors).toEqual([]);
  });

});
