import { legendList } from '../../../../ui/RuntimeLegends.js';
import { UrbanSpatialOperatorBase } from '../shared/UrbanSpatialOperatorBase.js';
import { UrbanNetworkLayer } from '../shared/UrbanNetworkLayer.js';
import { UrbanNetworkMapView } from '../shared/UrbanNetworkMapView.js';
import { detailRows, formatUrbanValue, urbanPanel } from '../shared/UrbanViews.js';

export class UrbanRouteAndReachabilityAnalysisRuntime extends UrbanSpatialOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      mobilityMode: 'walking',
      reachabilityBudget: 1500,
      conditionWeight: 2,
      pickMode: 'start',
      opacity: 0.88,
      ...(nodeModel.params || {})
    };
    this.pending = new Map();
    this.requestId = 0;
    this.computeToken = 0;
  }

  async attach(options) {
    this.attachSpatial(options);
    if (!this.inputs.network) throw new Error('Route and Reachability Analysis requires UrbanMobilityNetworkDataset.');
    this.layer = this.addLayer(new UrbanNetworkLayer({
      dataset: this.inputs.network, ownerId: this.id, opacity: this.params.opacity
    }), { focus: true });
    this.sceneManager.setFeaturePickables(
      this.id, [this.layer.lines],
      (hit) => this.layer.resolvePick(hit),
      (pick) => this.pickNetwork(pick)
    );
    this.worker = new Worker(new URL('../../../../workers/urban-routing-worker.js', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', (event) => {
      const pending = this.pending.get(event.data.id);
      if (!pending) return;
      this.pending.delete(event.data.id);
      pending.resolve(event.data);
    });
    this.createPanels();
    this.registerContributions();
    this.installControls();
    this.mapView = new UrbanNetworkMapView(
      this.mapPanel.querySelector('.urban-map-host'),
      this.inputs.network,
      { onSelect: (edge) => this.pickNetwork({ edge, position: this.inputs.network.getPath(edge)[0] }) }
    );
    await this.initializeWorker();
    const conditionInput = this.inputs.conditionState;
    if (conditionInput?.subscribe) {
      this.track(conditionInput.subscribe((dataset) => {
        this.conditionDataset = dataset;
        this.recompute();
      }));
    }
    this.conditionDataset = conditionInput?.peekDataset?.()
      || conditionInput?.getDataset?.()
      || (conditionInput?.listRows ? conditionInput : null);
    this.track(this.context.subscribe('urbanRouteStart', (value, change) => {
      if (change?.source !== this.id) {
        this.startNodeId = value || null;
        this.recompute();
      }
    }, { immediate: true }));
    this.track(this.context.subscribe('urbanRouteEnd', (value, change) => {
      if (change?.source !== this.id) {
        this.endNodeId = value || null;
        this.recompute();
      }
    }, { immediate: true }));
    this.updatePickButtons();
    await this.recompute();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Route and Reachability Controls', 'urban-route-controls',
      '<div class="control-grid urban-control-grid">' +
      '<label>Mobility mode<select class="urban-route-mode"><option value="walking">Walking</option><option value="cycling">Cycling</option><option value="vehicle">Vehicle</option></select></label>' +
      '<label>Reachability budget<input class="urban-route-budget" type="number" min="100" step="100"></label>' +
      '<label>Condition weight<input class="urban-route-weight" type="range" min="0" max="8" step="0.25"></label>' +
      '<button class="urban-pick-start" type="button">Pick start</button><button class="urban-pick-end" type="button">Pick end</button>' +
      '<button class="urban-clear-route" type="button">Clear route</button>' +
      '<div class="urban-quality-notice urban-route-status"><strong>Route status</strong><span>Select a start and end location.</span></div>' +
      '</div>');
    this.mapPanel = urbanPanel('Route / Reachability Map', 'urban-route-map',
      '<div class="urban-map-host"></div>');
    this.summaryPanel = urbanPanel('Route Comparison', 'urban-route-summary',
      '<div class="urban-summary-content"></div>');
    this.detailPanel = urbanPanel('Route Network Detail', 'urban-route-detail',
      '<div class="urban-detail-content"></div>');
    this.legendPanel = urbanPanel('Route and Reachability Legend', 'urban-route-legend',
      '<div class="urban-legend-content"></div>');
  }

  registerContributions() {
    this.registerLayerContribution({
      id: this.id + ':route-layer', label: 'Route and Reachability Layer',
      layer: this.layer, objectSystem: 'urbanRoute'
    });
    [
      [':controls', 'Route and Reachability Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      [':map', 'Route / Reachability Map', this.mapPanel, 'topology-view', 'detail', 'bottom', 'canvas'],
      [':summary', 'Route Comparison', this.summaryPanel, 'panel', 'detail', 'right', 'table'],
      [':detail', 'Route Network Detail', this.detailPanel, 'panel', 'detail', 'right', 'table'],
      [':legend', 'Route and Reachability Legend', this.legendPanel, 'legend', 'legend', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile]) => this.registerPanelContribution({
      id: this.id + suffix, label, element, kind, semanticRole: role,
      objectSystem: 'urbanRoute', region, profile
    }));
  }

  installControls() {
    const mode = this.controlPanel.querySelector('.urban-route-mode');
    const budget = this.controlPanel.querySelector('.urban-route-budget');
    const weight = this.controlPanel.querySelector('.urban-route-weight');
    mode.value = this.params.mobilityMode;
    budget.value = String(this.params.reachabilityBudget);
    weight.value = String(this.params.conditionWeight);
    mode.addEventListener('change', () => {
      this.params.mobilityMode = mode.value;
      this.context.set('urbanMobilityMode', mode.value, { source: this.id });
      this.recompute();
    });
    budget.addEventListener('change', () => {
      this.params.reachabilityBudget = Math.max(100, Number(budget.value) || 1500);
      this.recompute();
    });
    weight.addEventListener('input', () => {
      this.params.conditionWeight = Number(weight.value);
    });
    weight.addEventListener('change', () => this.recompute());
    this.controlPanel.querySelector('.urban-pick-start').addEventListener('click', () => {
      this.params.pickMode = 'start';
      this.updatePickButtons();
    });
    this.controlPanel.querySelector('.urban-pick-end').addEventListener('click', () => {
      this.params.pickMode = 'end';
      this.updatePickButtons();
    });
    this.controlPanel.querySelector('.urban-clear-route').addEventListener('click', () => {
      this.startNodeId = null;
      this.endNodeId = null;
      this.context.update({ urbanRouteStart: null, urbanRouteEnd: null, selectedUrbanRoute: null }, { source: this.id });
      this.recompute();
    });
  }

  workerCall(payload, transfers = []) {
    const id = ++this.requestId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...payload, id }, transfers);
    });
  }

  async initializeWorker() {
    const edges = this.inputs.network.listEdges();
    const sources = new Uint32Array(edges.length);
    const targets = new Uint32Array(edges.length);
    const lengths = new Float32Array(edges.length);
    const directions = new Uint8Array(edges.length);
    const eligibility = new Uint8Array(edges.length);
    const directionCode = { both: 0, forward: 1, reverse: 2, unknown: 3 };
    edges.forEach((edge, index) => {
      sources[index] = Number(edge.source.replace('junction-', ''));
      targets[index] = Number(edge.target.replace('junction-', ''));
      lengths[index] = edge.length;
      directions[index] = directionCode[edge.direction] ?? 3;
      eligibility[index] = edge.eligibilityMask;
    });
    await this.workerCall({
      type: 'init',
      nodeCount: this.inputs.network.listNodes().length,
      edgeCount: edges.length,
      sources: sources.buffer,
      targets: targets.buffer,
      lengths: lengths.buffer,
      directions: directions.buffer,
      eligibility: eligibility.buffer
    }, [sources.buffer, targets.buffer, lengths.buffer, directions.buffer, eligibility.buffer]);
  }

  updatePickButtons() {
    this.controlPanel.querySelector('.urban-pick-start').classList.toggle('active', this.params.pickMode === 'start');
    this.controlPanel.querySelector('.urban-pick-end').classList.toggle('active', this.params.pickMode === 'end');
  }

  pickNetwork(pick) {
    if (!pick?.position) return false;
    const node = this.inputs.network.nearestNode(pick.position, this.params.mobilityMode);
    if (!node) return false;
    if (this.params.pickMode === 'start') {
      this.startNodeId = node.id;
      this.params.pickMode = 'end';
      this.context.set('urbanRouteStart', node.id, { source: this.id });
    } else {
      this.endNodeId = node.id;
      this.context.set('urbanRouteEnd', node.id, { source: this.id });
    }
    this.publishSelection('selectedUrbanRoadSegment', 'urbanRoadSegment', pick.edge?.id || null);
    this.context.set('selectedUrbanLocation', pick.position, { source: this.id });
    this.updatePickButtons();
    this.recompute();
    return true;
  }

  conditionScores() {
    if (!this.conditionDataset || this.params.mobilityMode === 'cycling') return null;
    const scores = new Float32Array(this.inputs.network.listEdges().length);
    scores.fill(Number.NaN);
    this.inputs.network.listEdges().forEach((edge, index) => {
      const row = this.conditionDataset.getEdgeState(edge.id);
      if (Number.isFinite(row?.conditionScore)) scores[index] = row.conditionScore;
    });
    return scores;
  }

  async recompute() {
    if (!this.worker || !this.startNodeId) {
      this.clearViews();
      return;
    }
    const token = ++this.computeToken;
    const start = Number(this.startNodeId.replace('junction-', ''));
    const target = this.endNodeId ? Number(this.endNodeId.replace('junction-', '')) : -1;
    const scores = this.conditionScores();
    const status = this.controlPanel.querySelector('.urban-route-status span');
    status.textContent = 'Computing route and reachable network...';
    const payload = {
      type: 'route', start, target, mode: this.params.mobilityMode,
      budget: Number(this.params.reachabilityBudget),
      conditionWeight: Number(this.params.conditionWeight),
      conditionScores: scores?.buffer || null
    };
    const result = await this.workerCall(payload, scores ? [scores.buffer] : []);
    if (token !== this.computeToken) return;
    const edges = this.inputs.network.listEdges();
    const baselineIds = Array.from(new Uint32Array(result.baselineRoute), (index) => edges[index]?.id).filter(Boolean);
    const climateIds = Array.from(new Uint32Array(result.climateRoute), (index) => edges[index]?.id).filter(Boolean);
    const reachableIds = Array.from(new Uint32Array(result.reachableEdges), (index) => edges[index]?.id).filter(Boolean);
    const reachableSet = new Set(reachableIds);
    this.routeResult = { baselineIds, climateIds, reachableIds, baselineCost: result.baselineCost, climateCost: result.climateCost };
    this.layer.setEdgeStyles((edge) => ({
      color: reachableSet.has(edge.id) ? '#38bdf8' : '#475569',
      opacity: reachableSet.has(edge.id) ? 0.8 : 0.08
    }));
    this.layer.setRouteLayers([
      { edgeIds: baselineIds, color: '#f59e0b', y: 0.7 },
      { edgeIds: climateIds, color: '#f43f5e', y: 1.0 }
    ]);
    this.mapView?.setRoute(climateIds);
    this.context.set('selectedUrbanRoute', {
      baseline: baselineIds, climateAware: climateIds,
      startNodeId: this.startNodeId, endNodeId: this.endNodeId
    }, { source: this.id });
    this.updateSummary();
    status.textContent = this.endNodeId ? 'Route ready.' : 'Reachable network ready; pick an end location.';
    this.sceneManager.requestRenderBurst?.();
  }

  clearViews() {
    this.layer?.setEdgeStyles(() => ({ color: '#64748b', opacity: 0.42 }));
    this.layer?.clearOverlays();
    this.mapView?.setRoute([]);
    if (this.summaryPanel) {
      this.summaryPanel.querySelector('.urban-summary-content').innerHTML =
        '<div class="empty-state">Pick a start location to compute reachability.</div>';
    }
  }

  updateSummary() {
    const result = this.routeResult || {};
    const hasCondition = Boolean(this.conditionDataset && this.params.mobilityMode !== 'cycling');
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Mobility mode', this.params.mobilityMode], ['Start node', this.startNodeId],
      ['End node', this.endNodeId], ['Reachability budget', this.params.reachabilityBudget + ' m-cost'],
      ['Reachable segments', result.reachableIds?.length],
      ['Baseline route segments', result.baselineIds?.length],
      ['Climate-aware route segments', result.climateIds?.length],
      ['Baseline cost', formatUrbanValue(result.baselineCost, 'm-cost')],
      ['Climate-aware cost', formatUrbanValue(result.climateCost, 'm-cost')],
      ['Condition Dataset revision', this.conditionDataset?.revision],
      ['Condition use', hasCondition ? 'Modeled-exposure preference' : 'Baseline distance only']
    ]);
    this.legendPanel.querySelector('.urban-legend-content').innerHTML = legendList([
      { label: 'Reachable subnetwork', color: '#38bdf8' },
      { label: 'Baseline shortest-distance route', color: '#f59e0b' },
      { label: 'Climate-aware route', color: '#f43f5e' },
      { label: 'Outside budget', color: '#475569' }
    ]);
    this.detailPanel.querySelector('.urban-detail-content').innerHTML =
      '<div class="urban-quality-notice"><strong>Cost semantics</strong><span>Climate-aware cost represents long-term modeled exposure preference, not real-time travel time.</span></div>';
  }

  onPanelShown(id) {
    if (id === this.id + ':map') this.mapView?.resize();
  }

  cleanup() {
    this.pending.forEach(({ reject }) => reject?.(new Error('Operator disposed.')));
    this.pending.clear();
    this.worker?.terminate();
    this.mapView?.dispose();
    this.cleanupSpatial();
  }
}
