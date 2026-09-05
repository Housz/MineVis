import { sampleColor } from '../../../../utils/colors.js';
import { legendList } from '../../../../ui/RuntimeLegends.js';
import { createNetworkConditionStateDataset } from '../../../datasets/NetworkConditionState/factory.js';
import { UrbanSpatialOperatorBase } from '../shared/UrbanSpatialOperatorBase.js';
import { UrbanNetworkLayer } from '../shared/UrbanNetworkLayer.js';
import { UrbanDistributionView, detailRows, formatUrbanValue, urbanPanel } from '../shared/UrbanViews.js';

const CONDITION_CLASSES = [
  { id: 'low', label: 'Low modeled exposure', color: '#22c55e' },
  { id: 'moderate', label: 'Moderate modeled exposure', color: '#eab308' },
  { id: 'high', label: 'High modeled exposure', color: '#f97316' },
  { id: 'severe', label: 'Severe modeled exposure', color: '#ef4444' }
];

function percentile(sorted, value) {
  if (!sorted.length) return 0;
  const index = Math.max(0, Math.min(sorted.length - 1, Math.round((sorted.length - 1) * value)));
  return sorted[index];
}

function conditionClass(score) {
  if (!Number.isFinite(score)) return 'missing';
  return CONDITION_CLASSES[Math.min(3, Math.floor(score * 4))].id;
}

export class WinterMobilityConditionAnalysisRuntime extends UrbanSpatialOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      modelCase: 'H107',
      conditionMetric: 'difficultPedestrianConditionsHours',
      aggregation: 'mean',
      opacity: 0.95,
      ...(nodeModel.params || {})
    };
    this.outputRevision = 0;
    this.computeRevision = 0;
    this.pending = new Map();
  }

  async attach(options) {
    this.attachSpatial(options);
    if (!this.inputs.network || !this.inputs.projection) {
      throw new Error('Winter Mobility Condition Analysis requires mobility network and climate projection inputs.');
    }
    this.layer = this.addLayer(new UrbanNetworkLayer({
      dataset: this.inputs.network, ownerId: this.id, opacity: this.params.opacity
    }), { focus: true });
    this.sceneManager.setFeaturePickables(
      this.id, [this.layer.lines],
      (hit) => this.layer.resolvePick(hit),
      (pick) => this.selectEdge(pick?.edge)
    );
    this.worker = new Worker(new URL('../../../../workers/urban-condition-worker.js', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', (event) => {
      const request = this.pending.get(event.data.id);
      if (!request) return;
      this.pending.delete(event.data.id);
      request.resolve(event.data);
    });
    this.createPanels();
    this.registerContributions();
    this.installControls();
    this.distributionView = new UrbanDistributionView(
      this.distributionPanel.querySelector('.urban-distribution-host')
    );
    this.track(this.context.subscribe('selectedUrbanRoadSegment', (id, change) => {
      if (change?.source !== this.id) this.applySelection(id);
    }, { immediate: true }));
    await this.recompute();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Winter Mobility Condition Controls', 'urban-winter-controls',
      '<div class="control-grid urban-control-grid">' +
      '<label>Model case<select class="urban-winter-case"></select></label>' +
      '<label>Condition metric<select class="urban-winter-metric"><option value="difficultPedestrianConditionsHours">Difficult pedestrian-condition hours</option><option value="difficultVehicleTrafficHours">Difficult vehicle-traffic hours</option></select></label>' +
      '<label>Aggregation<select class="urban-winter-aggregation"><option value="mean">Length-weighted mean</option><option value="maximum">Maximum exposure</option></select></label>' +
      '<label>Opacity<input class="urban-winter-opacity" type="range" min="0.1" max="1" step="0.02"></label>' +
      '<div class="urban-quality-notice urban-compute-status"><strong>Model semantics</strong><span>Climatological difficult-condition exposure; not real-time traffic state.</span></div>' +
      '</div>');
    this.distributionPanel = urbanPanel('Network Condition Distribution', 'urban-winter-distribution',
      '<div class="urban-distribution-host"></div>');
    this.summaryPanel = urbanPanel('Network Condition Coverage', 'urban-winter-summary',
      '<div class="urban-summary-content"></div>');
    this.detailPanel = urbanPanel('Winter-condition Edge Detail', 'urban-winter-detail',
      '<div class="urban-detail-content"></div>');
    this.legendPanel = urbanPanel('Winter Mobility Legend', 'urban-winter-legend',
      '<div class="urban-legend-content"></div>');
  }

  registerContributions() {
    this.registerLayerContribution({
      id: this.id + ':condition-layer', label: 'Network Condition Overlay',
      layer: this.layer, objectSystem: 'networkConditionState'
    });
    [
      [':controls', 'Winter Mobility Condition Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      [':distribution', 'Network Condition Distribution', this.distributionPanel, 'chart', 'detail', 'bottom', 'chart'],
      [':summary', 'Network Condition Coverage', this.summaryPanel, 'panel', 'detail', 'right', 'table'],
      [':detail', 'Winter-condition Edge Detail', this.detailPanel, 'panel', 'detail', 'right', 'table'],
      [':legend', 'Winter Mobility Legend', this.legendPanel, 'legend', 'legend', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile]) => this.registerPanelContribution({
      id: this.id + suffix, label, element, kind, semanticRole: role,
      objectSystem: 'networkConditionState', region, profile
    }));
  }

  installControls() {
    const cases = this.inputs.projection.listModelCases();
    const caseControl = this.controlPanel.querySelector('.urban-winter-case');
    caseControl.innerHTML = cases.map((item) =>
      '<option value="' + item.id + '">' + item.id + ' - ' + item.periodStart + '-' + item.periodEnd + '</option>'
    ).join('');
    const metric = this.controlPanel.querySelector('.urban-winter-metric');
    const aggregation = this.controlPanel.querySelector('.urban-winter-aggregation');
    const opacity = this.controlPanel.querySelector('.urban-winter-opacity');
    caseControl.value = this.params.modelCase;
    metric.value = this.params.conditionMetric;
    aggregation.value = this.params.aggregation;
    opacity.value = String(this.params.opacity);
    [caseControl, metric, aggregation].forEach((control) => control.addEventListener('change', () => {
      this.params.modelCase = caseControl.value;
      this.params.conditionMetric = metric.value;
      this.params.aggregation = aggregation.value;
      this.context.update({
        urbanModelCase: this.params.modelCase,
        activeUrbanConditionMetric: this.params.conditionMetric
      }, { source: this.id });
      this.recompute();
    }));
    opacity.addEventListener('input', () => this.layer.setOpacity(Number(opacity.value)));
  }

  globalRange() {
    const values = [];
    this.inputs.projection.listModelCases().forEach((modelCase) => {
      const field = this.inputs.projection.getField(modelCase.id, this.params.conditionMetric);
      for (const value of field?.values || []) if (Number.isFinite(value)) values.push(value);
    });
    values.sort((a, b) => a - b);
    return { p05: percentile(values, 0.05), p95: percentile(values, 0.95) };
  }

  runWorker(field, range) {
    const id = ++this.computeRevision;
    const edges = this.inputs.network.bundle.edges.slice();
    const associations = this.inputs.network.bundle.associations?.slice() || new Uint32Array();
    const values = field.values.slice();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({
        id,
        edgesBuffer: edges.buffer,
        associationsBuffer: associations.buffer,
        fieldBuffer: values.buffer,
        edgeStride: this.inputs.network.bundle.manifest?.layout?.edgeStride || 8,
        aggregation: this.params.aggregation,
        p05: range.p05,
        p95: range.p95
      }, [edges.buffer, associations.buffer, values.buffer]);
    });
  }

  async recompute() {
    const revision = this.computeRevision + 1;
    const status = this.controlPanel.querySelector('.urban-compute-status span');
    status.textContent = 'Computing edge-condition association...';
    const modelCase = this.inputs.projection.listModelCases().find((item) => item.id === this.params.modelCase);
    const field = this.inputs.projection.getField(this.params.modelCase, this.params.conditionMetric);
    if (!field) {
      status.textContent = 'The selected model field is unavailable.';
      return;
    }
    const result = await this.runWorker(field, this.globalRange());
    if (result.id !== this.computeRevision || revision !== result.id) return;
    const values = new Float32Array(result.values);
    const scores = new Float32Array(result.scores);
    const coverage = new Float32Array(result.coverage);
    const sampleCounts = new Uint32Array(result.sampleCounts);
    const edges = this.inputs.network.listEdges();
    const rows = edges.map((edge, index) => ({
      edgeId: edge.id,
      modelCaseId: this.params.modelCase,
      periodStart: modelCase?.periodStart,
      periodEnd: modelCase?.periodEnd,
      conditionMetric: this.params.conditionMetric,
      difficultHours: Number.isFinite(values[index]) ? values[index] : null,
      conditionScore: Number.isFinite(scores[index]) ? scores[index] : null,
      conditionClass: conditionClass(scores[index]),
      coverageFraction: coverage[index],
      sampleCount: sampleCounts[index],
      provenance: 'URCLIM SHP field spatially associated with Helsinki road geometry'
    }));
    this.conditionDataset = createNetworkConditionStateDataset(rows, {
      revision: ++this.outputRevision,
      provenance: {
        operatorId: this.id,
        modelCaseId: this.params.modelCase,
        metric: this.params.conditionMetric,
        aggregation: this.params.aggregation,
        networkBundleVersion: this.inputs.network.bundle.manifest?.schemaVersion
      },
      networkEdgeIds: edges.map((edge) => edge.id)
    });
    this.publishOutput('conditionState', this.conditionDataset);
    this.updateViews();
    status.textContent = 'Ready - Dataset revision ' + this.outputRevision;
  }

  updateViews() {
    const rows = this.conditionDataset?.listRows() || [];
    this.layer.setEdgeStyles((edge) => {
      const row = this.conditionDataset.getEdgeState(edge.id);
      return Number.isFinite(row?.conditionScore)
        ? { color: sampleColor('heat', row.conditionScore), opacity: 1 }
        : { color: '#475569', opacity: 0.08 };
    });
    this.distributionView.setHistogram(rows.map((row) => row.difficultHours));
    const coverage = this.conditionDataset.getCoverageSummary();
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Dataset revision', this.outputRevision], ['Model case', this.params.modelCase],
      ['Metric', this.params.conditionMetric], ['Aggregation', this.params.aggregation],
      ['Network edges', coverage.edgeCount], ['Matched edges', coverage.matchedEdgeCount],
      ['Unmatched edges', coverage.unmatchedEdgeCount],
      ['Mean support coverage', (coverage.meanCoverage * 100).toFixed(1) + '%']
    ]);
    this.legendPanel.querySelector('.urban-legend-content').innerHTML = legendList([
      ...CONDITION_CLASSES.map((item) => ({ label: item.label, color: item.color })),
      { label: 'No climate support', color: '#475569', meta: 'missing, not zero' }
    ]);
    this.applySelection(this.context.get('selectedUrbanRoadSegment'));
    this.sceneManager.requestRenderBurst?.();
  }

  selectEdge(edge) {
    if (!edge) return false;
    this.publishSelection('selectedUrbanRoadSegment', 'urbanRoadSegment', edge.id);
    this.applySelection(edge.id);
    return true;
  }

  applySelection(edgeId) {
    const edge = edgeId ? this.inputs.network.getEdge(edgeId) : null;
    const row = edge ? this.conditionDataset?.getEdgeState(edge.id) : null;
    this.layer.setSelection(edge ? [edge.id] : [], edge?.id || null);
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = edge
      ? detailRows([
          ['Segment', edge.id], ['Road', edge.label], ['Length', edge.length.toFixed(1) + ' m'],
          ['Model case', row?.modelCaseId], ['Condition metric', row?.conditionMetric],
          ['Difficult hours', formatUrbanValue(row?.difficultHours, 'hours')],
          ['Normalized score', formatUrbanValue(row?.conditionScore)],
          ['Condition class', row?.conditionClass],
          ['Climate support', ((row?.coverageFraction || 0) * 100).toFixed(1) + '%'],
          ['Sample cells', row?.sampleCount]
        ])
      : '<div class="empty-state">Select a road segment.</div>';
  }

  cleanup() {
    this.pending.forEach(({ reject }) => reject?.(new Error('Operator disposed.')));
    this.pending.clear();
    this.worker?.terminate();
    this.distributionView?.dispose();
    this.cleanupSpatial();
  }
}
