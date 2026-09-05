import { sampleColor, generateCssGradient } from '../../../../utils/colors.js';
import { legendGradient, legendList } from '../../../../ui/RuntimeLegends.js';
import { UrbanSpatialOperatorBase } from '../shared/UrbanSpatialOperatorBase.js';
import { UrbanClimateGridLayer } from '../shared/UrbanClimateGridLayer.js';
import { UrbanClimateComparisonView } from '../shared/UrbanClimateComparisonView.js';
import { UrbanDistributionView, detailRows, formatUrbanValue, urbanPanel } from '../shared/UrbanViews.js';

export class UrbanClimateProjectionAnalysisRuntime extends UrbanSpatialOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      modelCaseA: 'H107', modelCaseB: 'H327',
      activeVariable: 'summerAirTemperatureC',
      comparisonMode: 'single', colormap: 'heat', opacity: 0.76,
      ...(nodeModel.params || {})
    };
  }

  async attach(options) {
    this.attachSpatial(options);
    if (!this.inputs.projection) throw new Error('Urban Climate Projection Analysis requires UrbanClimateProjectionDataset.');
    this.layer = this.addLayer(new UrbanClimateGridLayer({
      dataset: this.inputs.projection, ownerId: this.id, opacity: this.params.opacity
    }), { focus: true });
    this.sceneManager.setFeaturePickables(
      this.id, [this.layer.mesh],
      (hit) => this.layer.resolvePick(hit),
      (pick) => this.selectCell(pick)
    );
    this.createPanels();
    this.registerContributions();
    this.installControls();
    this.comparisonView = new UrbanClimateComparisonView(
      this.mapPanel.querySelector('.urban-climate-map-host'),
      this.inputs.projection
    );
    this.distributionView = new UrbanDistributionView(
      this.distributionPanel.querySelector('.urban-distribution-host')
    );
    this.track(this.context.subscribe('selectedUrbanClimateCell', (id, change) => {
      if (change?.source !== this.id) this.updateDetail(id);
    }, { immediate: true }));
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Urban Climate Projection Controls', 'urban-climate-controls',
      '<div class="control-grid urban-control-grid">' +
      '<label>View mode<select class="urban-climate-mode"><option value="single">Single</option><option value="difference">Difference</option><option value="comparison">Side-by-side comparison</option></select></label>' +
      '<label>Case A<select class="urban-case-a"></select></label>' +
      '<label>Case B<select class="urban-case-b"></select></label>' +
      '<label>Variable<select class="urban-climate-variable"></select></label>' +
      '<label>Color map<select class="urban-climate-colormap"><option value="heat">Heat</option><option value="viridis">Viridis</option><option value="rainbow">Rainbow</option></select></label>' +
      '<label>Opacity<input class="urban-climate-opacity" type="range" min="0.1" max="1" step="0.02"></label>' +
      '</div>');
    this.mapPanel = urbanPanel('Synchronized Climate Maps', 'urban-climate-maps',
      '<div class="urban-climate-map-host"></div>');
    this.distributionPanel = urbanPanel('Climate Distribution / Difference', 'urban-climate-distribution',
      '<div class="urban-distribution-host"></div>');
    this.detailPanel = urbanPanel('Climate Cell Detail', 'urban-climate-detail',
      '<div class="urban-detail-content"></div>');
    this.summaryPanel = urbanPanel('Climate Projection Summary', 'urban-climate-summary',
      '<div class="urban-summary-content"></div>');
    this.legendPanel = urbanPanel('Climate Projection Legend', 'urban-climate-legend',
      '<div class="urban-legend-content"></div>');
  }

  registerContributions() {
    this.registerLayerContribution({
      id: this.id + ':climate-layer', label: 'Urban Climate Field Layer',
      layer: this.layer, objectSystem: 'urbanClimateProjection'
    });
    [
      [':controls', 'Urban Climate Projection Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      [':maps', 'Synchronized Climate Maps', this.mapPanel, 'drawing', 'detail', 'bottom', 'canvas'],
      [':distribution', 'Climate Distribution / Difference', this.distributionPanel, 'chart', 'detail', 'bottom', 'chart'],
      [':detail', 'Climate Cell Detail', this.detailPanel, 'panel', 'detail', 'right', 'table'],
      [':summary', 'Climate Projection Summary', this.summaryPanel, 'panel', 'detail', 'right', 'table'],
      [':legend', 'Climate Projection Legend', this.legendPanel, 'legend', 'legend', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile]) => this.registerPanelContribution({
      id: this.id + suffix, label, element, kind, semanticRole: role,
      objectSystem: 'urbanClimateProjection', region, profile
    }));
  }

  installControls() {
    const cases = this.inputs.projection.listModelCases();
    const variables = this.inputs.projection.listVariables();
    const option = (value, label) => '<option value="' + value + '">' + label + '</option>';
    const caseOptions = cases.map((item) => option(item.id, item.id + ' - ' + item.periodStart + '-' + item.periodEnd + ' - ' + item.urbanForm)).join('');
    const variableOptions = variables.map((item) => option(item.id, item.label)).join('');
    const controls = {
      mode: this.controlPanel.querySelector('.urban-climate-mode'),
      caseA: this.controlPanel.querySelector('.urban-case-a'),
      caseB: this.controlPanel.querySelector('.urban-case-b'),
      variable: this.controlPanel.querySelector('.urban-climate-variable'),
      colormap: this.controlPanel.querySelector('.urban-climate-colormap'),
      opacity: this.controlPanel.querySelector('.urban-climate-opacity')
    };
    controls.caseA.innerHTML = caseOptions;
    controls.caseB.innerHTML = caseOptions;
    controls.variable.innerHTML = variableOptions;
    controls.mode.value = this.params.comparisonMode;
    controls.caseA.value = this.params.modelCaseA;
    controls.caseB.value = this.params.modelCaseB;
    controls.variable.value = this.params.activeVariable;
    controls.colormap.value = this.params.colormap;
    controls.opacity.value = String(this.params.opacity);
    ['mode', 'caseA', 'caseB', 'variable', 'colormap'].forEach((key) => {
      controls[key].addEventListener('change', () => {
        this.params.comparisonMode = controls.mode.value;
        this.params.modelCaseA = controls.caseA.value;
        this.params.modelCaseB = controls.caseB.value;
        this.params.activeVariable = controls.variable.value;
        this.params.colormap = controls.colormap.value;
        this.context.update({
          urbanModelCase: this.params.modelCaseA,
          activeUrbanClimateVariable: this.params.activeVariable
        }, { source: this.id });
        this.updateAll();
      });
    });
    controls.opacity.addEventListener('input', () => this.layer.setOpacity(Number(controls.opacity.value)));
  }

  activeFields() {
    const dataset = this.inputs.projection;
    const left = dataset.getField(this.params.modelCaseA, this.params.activeVariable);
    const right = dataset.getField(this.params.modelCaseB, this.params.activeVariable);
    const difference = dataset.getDifference(this.params.modelCaseA, this.params.modelCaseB, this.params.activeVariable);
    return { left, right, difference };
  }

  updateAll() {
    const fields = this.activeFields();
    const active = this.params.comparisonMode === 'difference'
      ? fields.difference
      : this.params.comparisonMode === 'comparison' ? fields.right : fields.left;
    const values = Array.from(active?.values || []).filter(Number.isFinite);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    this.layer.setCellStyles((cell, index) => {
      const value = active?.values[index];
      if (!Number.isFinite(value)) return { color: '#475569', opacity: 0.12 };
      return { color: sampleColor(this.params.colormap, (value - min) / ((max - min) || 1)), opacity: 1 };
    });
    const mapFields = this.params.comparisonMode === 'comparison'
      ? [fields.left, fields.right]
      : [active];
    const labels = this.params.comparisonMode === 'comparison'
      ? [this.params.modelCaseA, this.params.modelCaseB]
      : [this.params.comparisonMode === 'difference' ? this.params.modelCaseB + ' - ' + this.params.modelCaseA : this.params.modelCaseA];
    this.comparisonView?.setModel({ fields: mapFields, labels, colormap: this.params.colormap });
    this.distributionView?.setHistogram(values);
    this.updateSummary(active, fields, min, max);
    this.updateLegend(active, min, max);
    this.updateDetail(this.context.get('selectedUrbanClimateCell'));
    this.sceneManager.requestRenderBurst?.();
  }

  updateSummary(active, fields, min, max) {
    const variable = this.inputs.projection.getVariable(this.params.activeVariable);
    const leftCoverage = this.inputs.projection.getCoverage(this.params.modelCaseA, this.params.activeVariable);
    const rightCoverage = this.inputs.projection.getCoverage(this.params.modelCaseB, this.params.activeVariable);
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Variable', variable?.label], ['Unit', variable?.unit],
      ['View mode', this.params.comparisonMode], ['Case A', this.params.modelCaseA],
      ['Case B', this.params.modelCaseB], ['Minimum', formatUrbanValue(min, variable?.unit)],
      ['Maximum', formatUrbanValue(max, variable?.unit)],
      ['Case A coverage', (leftCoverage.fraction * 100).toFixed(1) + '%'],
      ['Case B coverage', (rightCoverage.fraction * 100).toFixed(1) + '%'],
      ['Support differences', fields.difference?.supportDifferenceCount]
    ]);
  }

  updateLegend(active, min, max) {
    const variable = this.inputs.projection.getVariable(this.params.activeVariable);
    this.legendPanel.querySelector('.urban-legend-content').innerHTML =
      legendGradient({
        label: variable?.label || this.params.activeVariable,
        gradient: generateCssGradient(this.params.colormap),
        range: formatUrbanValue(min, variable?.unit) + ' - ' + formatUrbanValue(max, variable?.unit)
      }) + legendList([{ label: 'Missing / unsupported cell', color: '#475569', meta: 'not zero' }]);
  }

  selectCell(pick) {
    if (!pick) return false;
    this.publishSelection('selectedUrbanClimateCell', 'urbanClimateCell', pick.id, { cellIndex: pick.cellIndex });
    this.context.set('selectedUrbanLocation', pick.position, { source: this.id });
    this.updateDetail(pick.id);
    return true;
  }

  updateDetail(cellId) {
    const index = Number(String(cellId || '').replace(/^[^0-9]+/, ''));
    const validIndex = Number.isInteger(index) && index >= 0 ? index : -1;
    const { left, right, difference } = this.activeFields();
    const variable = this.inputs.projection.getVariable(this.params.activeVariable);
    const cell = validIndex >= 0 ? this.inputs.projection.getGeometrySupport().cells?.[validIndex] : null;
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = cell
      ? detailRows([
          ['Cell', cell.id], ['Variable', variable?.label],
          [this.params.modelCaseA, formatUrbanValue(left?.values[validIndex], variable?.unit)],
          [this.params.modelCaseB, formatUrbanValue(right?.values[validIndex], variable?.unit)],
          ['Difference', formatUrbanValue(difference?.values[validIndex], variable?.unit)],
          ['Support', difference?.support[validIndex] ? 'Both model cases' : 'Support differs / missing']
        ])
      : '<div class="empty-state">Select a climate grid cell.</div>';
  }

  onPanelShown(id) {
    if (id === this.id + ':maps') this.comparisonView?.resize();
  }

  cleanup() {
    this.comparisonView?.dispose();
    this.distributionView?.dispose();
    this.cleanupSpatial();
  }
}
