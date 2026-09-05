import { legendList } from '../../../../ui/RuntimeLegends.js';
import { UrbanSpatialOperatorBase } from '../shared/UrbanSpatialOperatorBase.js';
import { UrbanNetworkLayer } from '../shared/UrbanNetworkLayer.js';
import { UrbanNetworkMapView } from '../shared/UrbanNetworkMapView.js';
import { detailRows, urbanPanel } from '../shared/UrbanViews.js';

const COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#a78bfa', '#fb7185', '#22d3ee', '#84cc16', '#60a5fa'];

function categoryColor(value) {
  const text = String(value || 'Unknown');
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}

export class UrbanMobilityNetworkOverviewRuntime extends UrbanSpatialOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      mobilityMode: 'walking',
      colorBy: 'roadType',
      componentRank: 0,
      opacity: 0.9,
      ...(nodeModel.params || {})
    };
  }

  async attach(options) {
    this.attachSpatial(options);
    const network = this.inputs.network;
    if (!network) throw new Error('Urban Mobility Network Overview requires UrbanMobilityNetworkDataset.');
    this.layer = this.addLayer(new UrbanNetworkLayer({
      dataset: network,
      ownerId: this.id,
      opacity: this.params.opacity
    }), { focus: true });
    this.sceneManager.setFeaturePickables(
      this.id,
      [this.layer.lines],
      (hit) => this.layer.resolvePick(hit),
      (pick) => this.selectEdge(pick?.edge)
    );
    this.createPanels();
    this.installControls();
    this.registerContributions();
    this.mapView = new UrbanNetworkMapView(
      this.mapPanel.querySelector('.urban-map-host'),
      network,
      { onSelect: (edge) => this.selectEdge(edge) }
    );
    this.track(this.context.subscribe('selectedUrbanRoadSegment', (id, change) => {
      if (change?.source === this.id) return;
      this.applySelection(id);
    }, { immediate: true }));
    this.buildComponents();
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Urban Mobility Network Overview Controls', 'urban-mobility-controls',
      '<div class="control-grid urban-control-grid">' +
      '<label>Mobility mode<select class="urban-mobility-mode"><option value="walking">Walking</option><option value="cycling">Cycling</option><option value="vehicle">Vehicle</option></select></label>' +
      '<label>Color by<select class="urban-network-color"><option value="roadType">Road type</option><option value="hierarchy">Hierarchy</option><option value="gradeClass">Grade class</option><option value="component">Connected component</option></select></label>' +
      '<label>Component<select class="urban-component-filter"><option value="0">All components</option></select></label>' +
      '<label>Opacity<input class="urban-network-opacity" type="range" min="0.1" max="1" step="0.02"></label>' +
      '</div>');
    this.mapPanel = urbanPanel('Urban Mobility Network Map', 'urban-network-map',
      '<div class="urban-map-host"></div>');
    this.detailPanel = urbanPanel('Road / Network Detail', 'urban-network-detail',
      '<div class="urban-detail-content"></div>');
    this.summaryPanel = urbanPanel('Network Summary', 'urban-network-summary',
      '<div class="urban-summary-content"></div>');
    this.legendPanel = urbanPanel('Mobility Network Legend', 'urban-network-legend',
      '<div class="urban-legend-content"></div>');
  }

  registerContributions() {
    this.registerLayerContribution({
      id: this.id + ':network-layer', label: '3D Urban Road Network',
      layer: this.layer, objectSystem: 'urbanMobilityNetwork'
    });
    this.registerPanelContribution({
      id: this.id + ':controls', label: 'Urban Mobility Network Overview Controls',
      element: this.controlPanel, kind: 'control', semanticRole: 'control',
      objectSystem: 'urbanMobilityNetwork', region: 'right', profile: 'form'
    });
    this.registerPanelContribution({
      id: this.id + ':map', label: 'Urban Mobility Network Map',
      element: this.mapPanel, kind: 'topology-view', semanticRole: 'detail',
      objectSystem: 'urbanMobilityNetwork', region: 'bottom', profile: 'canvas'
    });
    this.registerPanelContribution({
      id: this.id + ':detail', label: 'Road / Network Detail',
      element: this.detailPanel, objectSystem: 'urbanMobilityNetwork', region: 'right'
    });
    this.registerPanelContribution({
      id: this.id + ':summary', label: 'Network Summary',
      element: this.summaryPanel, objectSystem: 'urbanMobilityNetwork', region: 'right'
    });
    this.registerPanelContribution({
      id: this.id + ':legend', label: 'Mobility Network Legend',
      element: this.legendPanel, kind: 'legend', semanticRole: 'legend',
      objectSystem: 'urbanMobilityNetwork', region: 'right'
    });
  }

  installControls() {
    const mode = this.controlPanel.querySelector('.urban-mobility-mode');
    const color = this.controlPanel.querySelector('.urban-network-color');
    const component = this.controlPanel.querySelector('.urban-component-filter');
    const opacity = this.controlPanel.querySelector('.urban-network-opacity');
    mode.value = this.params.mobilityMode;
    color.value = this.params.colorBy;
    opacity.value = String(this.params.opacity);
    mode.addEventListener('change', () => {
      this.params.mobilityMode = mode.value;
      this.context.set('urbanMobilityMode', mode.value, { source: this.id });
      this.buildComponents();
      this.updateAll();
    });
    color.addEventListener('change', () => {
      this.params.colorBy = color.value;
      this.updateAll();
    });
    component.addEventListener('change', () => {
      this.params.componentRank = Number(component.value);
      this.updateLayer();
    });
    opacity.addEventListener('input', () => this.layer.setOpacity(Number(opacity.value)));
  }

  buildComponents() {
    this.components = this.inputs.network.getConnectedComponents(this.params.mobilityMode);
    this.nodeToComponent = new Map();
    this.components.forEach((item, index) => item.nodeIds.forEach((id) => this.nodeToComponent.set(id, index + 1)));
    const select = this.controlPanel.querySelector('.urban-component-filter');
    select.innerHTML = '<option value="0">All components</option>' +
      this.components.slice(0, 20).map((item, index) =>
        '<option value="' + (index + 1) + '">Component ' + (index + 1) + ' (' + item.nodeCount + ' nodes)</option>'
      ).join('');
    if (this.params.componentRank > Math.min(20, this.components.length)) this.params.componentRank = 0;
    select.value = String(this.params.componentRank || 0);
  }

  edgeCategory(edge) {
    if (this.params.colorBy === 'component') return 'Component ' + (this.nodeToComponent.get(edge.source) || 'isolated');
    return edge[this.params.colorBy] || 'Unknown';
  }

  updateAll() {
    this.updateLayer();
    this.updateSummary();
    this.updateLegend();
    this.applySelection(this.context.get('selectedUrbanRoadSegment'));
  }

  updateLayer() {
    const selectedRank = Number(this.params.componentRank || 0);
    this.layer.setEdgeStyles((edge) => {
      const eligible = this.inputs.network.isEligible(edge, this.params.mobilityMode);
      const componentRank = this.nodeToComponent.get(edge.source) || 0;
      return {
        color: categoryColor(this.edgeCategory(edge)),
        opacity: eligible && (!selectedRank || componentRank === selectedRank) ? 1 : 0.05
      };
    });
    this.sceneManager.requestRenderBurst?.();
  }

  updateSummary() {
    const manifest = this.inputs.network.bundle.manifest || {};
    const counts = manifest.counts || {};
    const eligibleEdges = this.inputs.network.listEdges().filter((edge) =>
      this.inputs.network.isEligible(edge, this.params.mobilityMode));
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Source road entities', counts.sourceEntityCount],
      ['Graph junctions', counts.nodeCount],
      ['Graph segments', counts.edgeCount],
      ['Eligible segments', eligibleEdges.length],
      ['Connected components', this.components.length],
      ['Largest component', this.components[0]?.nodeCount],
      ['Missing geometries', counts.missingGeometryCount],
      ['Direction warnings', counts.directionWarningCount]
    ]);
  }

  updateLegend() {
    const counts = new Map();
    this.inputs.network.listEdges().forEach((edge) => {
      if (!this.inputs.network.isEligible(edge, this.params.mobilityMode)) return;
      const value = this.edgeCategory(edge);
      counts.set(value, (counts.get(value) || 0) + 1);
    });
    this.legendPanel.querySelector('.urban-legend-content').innerHTML = legendList(
      [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
        .map(([label, count]) => ({ label, color: categoryColor(label), meta: String(count) }))
    );
  }

  selectEdge(edge) {
    if (!edge) return false;
    this.publishSelection('selectedUrbanRoadSegment', 'urbanRoadSegment', edge.id, { sourceRoadId: edge.sourceRoadId });
    this.context.set('selectedUrbanLocation', this.inputs.network.getPath(edge)[0] || null, { source: this.id });
    this.applySelection(edge.id);
    return true;
  }

  applySelection(edgeId) {
    const edge = edgeId ? this.inputs.network.getEdge(edgeId) : null;
    this.layer.setSelection(edge ? [edge.id] : [], edge?.id || null);
    this.mapView?.setSelection(edge?.id || null);
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = edge
      ? detailRows([
          ['Segment', edge.id], ['Road', edge.label], ['Road type', edge.roadType],
          ['Subtype', edge.subtype], ['Hierarchy', edge.hierarchy], ['Grade', edge.gradeClass],
          ['Direction', edge.direction], ['Length', edge.length.toFixed(1) + ' m'],
          ['Source UUID', edge.sourceRoadId]
        ])
      : '<div class="empty-state">Select a road segment in 3D or the map.</div>';
    this.sceneManager.requestRenderBurst?.();
  }

  onPanelShown(id) {
    if (id === this.id + ':map') this.mapView?.resize();
  }

  cleanup() {
    this.mapView?.dispose();
    this.cleanupSpatial();
  }
}
