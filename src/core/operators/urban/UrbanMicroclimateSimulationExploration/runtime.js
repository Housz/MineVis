import { generateCssGradient } from '../../../../utils/colors.js';
import { legendGradient, legendList } from '../../../../ui/RuntimeLegends.js';
import { TimeSeriesChartView } from '../../../../ui/charts/TimeSeriesChartView.js';
import { UrbanSpatialOperatorBase } from '../shared/UrbanSpatialOperatorBase.js';
import { UrbanMicroclimateLayer } from '../shared/UrbanMicroclimateLayer.js';
import { detailRows, formatUrbanValue, urbanPanel } from '../shared/UrbanViews.js';

function rangeOf(values) {
  let min = Infinity, max = -Infinity, valid = 0;
  for (const value of values || []) {
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
    valid += 1;
  }
  return { min: valid ? min : 0, max: valid ? max : 1, valid };
}

export class UrbanMicroclimateSimulationExplorationRuntime extends UrbanSpatialOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      support: 'surface', activeVariable: 'surfaceTemperatureC',
      timestep: 12, comparisonMode: 'single', comparisonTimestep: 18,
      colormap: 'heat', sliceAxis: 'y', sliceValue: 20, sliceThickness: 12,
      windScale: 2, opacity: 0.88,
      ...(nodeModel.params || {})
    };
    this.updateToken = 0;
  }

  async attach(options) {
    this.attachSpatial(options);
    if (!this.inputs.simulation) throw new Error('Microclimate Simulation Exploration requires UrbanMicroclimateSimulationDataset.');
    this.createPanels();
    this.registerContributionsBeforeLayer();
    this.installControls();
    this.layer = new UrbanMicroclimateLayer({
      dataset: this.inputs.simulation, ownerId: this.id, opacity: this.params.opacity
    });
    await this.layer.initialize();
    this.addLayer(this.layer, { focus: true });
    this.registerLayerContribution({
      id: this.id + ':microclimate-layer', label: 'Microclimate Surface / Air Layer',
      layer: this.layer, objectSystem: 'urbanMicroclimateSimulation'
    });
    this.sceneManager.setFeaturePickables(
      this.id, [this.layer.surfaceMesh, this.layer.airPoints],
      (hit) => this.layer.resolvePick(hit),
      (pick) => this.selectCell(pick)
    );
    this.chartView = new TimeSeriesChartView(this.chartPanel.querySelector('.urban-chart-host'));
    this.track(this.context.subscribe('selectedMicroclimateCell', (id, change) => {
      if (change?.source !== this.id) this.updateProbe(id);
    }, { immediate: true }));
    await this.updateField();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Microclimate Simulation Controls', 'urban-microclimate-controls',
      '<div class="control-grid urban-control-grid">' +
      '<label>Spatial support<select class="micro-support"><option value="surface">Surface mesh</option><option value="air">3D air field</option></select></label>' +
      '<label>Variable<select class="micro-variable"></select></label>' +
      '<label>View<select class="micro-view"><option value="field">Field</option><option value="slice">Axis-aligned slice</option><option value="wind">Wind vectors</option></select></label>' +
      '<label>Comparison<select class="micro-comparison"><option value="single">Single timestep</option><option value="difference">Timestep difference</option></select></label>' +
      '<label>Compare with H<input class="micro-compare-time" type="number" min="1" max="23" step="1"></label>' +
      '<label>Slice axis<select class="micro-slice-axis"><option value="x">X</option><option value="y">Height</option><option value="z">Z</option></select></label>' +
      '<label>Slice position<input class="micro-slice-value" type="range" min="-100" max="200" step="1"></label>' +
      '<label>Slice thickness<input class="micro-slice-thickness" type="range" min="2" max="80" step="2"></label>' +
      '<label>Wind scale<input class="micro-wind-scale" type="range" min="0.2" max="8" step="0.2"></label>' +
      '<label>Opacity<input class="micro-opacity" type="range" min="0.1" max="1" step="0.02"></label>' +
      '<div class="urban-quality-notice micro-status"><strong>Simulation state</strong><span>Loading geometry and fields&</span></div>' +
      '</div>');
    this.timelinePanel = urbanPanel('Simulation Timeline', 'urban-microclimate-timeline',
      '<div class="urban-timeline-row"><button class="micro-play" type="button">Play</button><input class="micro-time" type="range" min="1" max="23" step="1"><strong class="micro-time-label">H12</strong></div>');
    this.chartPanel = urbanPanel('Microclimate Probe Time Series', 'urban-microclimate-chart chart-panel',
      '<div class="urban-chart-host"></div>');
    this.detailPanel = urbanPanel('Microclimate Cell Detail', 'urban-microclimate-detail',
      '<div class="urban-detail-content"></div>');
    this.summaryPanel = urbanPanel('Simulation Field Summary', 'urban-microclimate-summary',
      '<div class="urban-summary-content"></div>');
    this.legendPanel = urbanPanel('Microclimate Legend', 'urban-microclimate-legend',
      '<div class="urban-legend-content"></div>');
  }

  registerContributionsBeforeLayer() {
    [
      [':controls', 'Microclimate Simulation Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      [':timeline', 'Simulation Timeline', this.timelinePanel, 'timeline', 'control', 'bottom', 'form'],
      [':chart', 'Microclimate Probe Time Series', this.chartPanel, 'chart', 'detail', 'bottom', 'chart'],
      [':detail', 'Microclimate Cell Detail', this.detailPanel, 'panel', 'detail', 'right', 'table'],
      [':summary', 'Simulation Field Summary', this.summaryPanel, 'panel', 'detail', 'right', 'table'],
      [':legend', 'Microclimate Legend', this.legendPanel, 'legend', 'legend', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile]) => this.registerPanelContribution({
      id: this.id + suffix, label, element, kind, semanticRole: role,
      objectSystem: 'urbanMicroclimateSimulation', region, profile
    }));
  }

  installControls() {
    const controls = {
      support: this.controlPanel.querySelector('.micro-support'),
      variable: this.controlPanel.querySelector('.micro-variable'),
      view: this.controlPanel.querySelector('.micro-view'),
      comparison: this.controlPanel.querySelector('.micro-comparison'),
      comparisonTime: this.controlPanel.querySelector('.micro-compare-time'),
      sliceAxis: this.controlPanel.querySelector('.micro-slice-axis'),
      sliceValue: this.controlPanel.querySelector('.micro-slice-value'),
      sliceThickness: this.controlPanel.querySelector('.micro-slice-thickness'),
      windScale: this.controlPanel.querySelector('.micro-wind-scale'),
      opacity: this.controlPanel.querySelector('.micro-opacity'),
      time: this.timelinePanel.querySelector('.micro-time'),
      play: this.timelinePanel.querySelector('.micro-play')
    };
    this.controls = controls;
    controls.support.value = this.params.support;
    controls.view.value = 'field';
    controls.comparison.value = this.params.comparisonMode;
    controls.comparisonTime.value = String(this.params.comparisonTimestep);
    controls.sliceAxis.value = this.params.sliceAxis;
    controls.sliceValue.value = String(this.params.sliceValue);
    controls.sliceThickness.value = String(this.params.sliceThickness);
    controls.windScale.value = String(this.params.windScale);
    controls.opacity.value = String(this.params.opacity);
    controls.time.value = String(this.params.timestep);
    this.populateVariables();
    controls.support.addEventListener('change', () => {
      this.params.support = controls.support.value;
      this.populateVariables();
      this.updateField();
    });
    [controls.variable, controls.view, controls.comparison, controls.comparisonTime,
      controls.sliceAxis, controls.sliceValue, controls.sliceThickness, controls.windScale]
      .forEach((control) => control.addEventListener('change', () => this.readControlsAndUpdate()));
    controls.time.addEventListener('input', () => {
      this.params.timestep = Number(controls.time.value);
      this.timelinePanel.querySelector('.micro-time-label').textContent = 'H' + String(this.params.timestep).padStart(2, '0');
      this.context.set('microclimateTimestep', this.params.timestep, { source: this.id });
      this.updateField();
    });
    controls.opacity.addEventListener('input', () => this.layer?.setOpacity(Number(controls.opacity.value)));
    controls.play.addEventListener('click', () => this.togglePlay());
  }

  populateVariables() {
    const variables = this.inputs.simulation.listVariables({ support: this.params.support });
    this.controls.variable.innerHTML = variables.map((item) =>
      '<option value="' + item.id + '">' + item.label + '</option>'
    ).join('');
    if (!variables.some((item) => item.id === this.params.activeVariable)) {
      this.params.activeVariable = variables[0]?.id;
    }
    this.controls.variable.value = this.params.activeVariable;
    const wind = this.params.activeVariable === 'windVector';
    this.controls.view.value = wind ? 'wind' : (this.controls.view.value === 'wind' ? 'field' : this.controls.view.value);
  }

  readControlsAndUpdate() {
    this.params.activeVariable = this.controls.variable.value;
    this.params.comparisonMode = this.controls.comparison.value;
    this.params.comparisonTimestep = Number(this.controls.comparisonTime.value);
    this.params.sliceAxis = this.controls.sliceAxis.value;
    this.params.sliceValue = Number(this.controls.sliceValue.value);
    this.params.sliceThickness = Number(this.controls.sliceThickness.value);
    this.params.windScale = Number(this.controls.windScale.value);
    if (this.params.activeVariable === 'windVector') this.controls.view.value = 'wind';
    this.context.update({
      microclimateVariable: this.params.activeVariable,
      microclimateSupport: this.params.support,
      microclimateSlice: this.controls.view.value === 'slice'
        ? { axis: this.params.sliceAxis, value: this.params.sliceValue, thickness: this.params.sliceThickness }
        : null
    }, { source: this.id });
    this.updateField();
  }

  async activeField() {
    const first = await this.inputs.simulation.loadField(this.params.timestep, this.params.activeVariable);
    if (this.params.comparisonMode !== 'difference') return first;
    const second = await this.inputs.simulation.loadField(this.params.comparisonTimestep, this.params.activeVariable);
    if (!first || !second) return first;
    const values = new Float32Array(Math.min(first.values.length, second.values.length));
    for (let index = 0; index < values.length; index += 1) {
      values[index] = Number.isFinite(first.values[index]) && Number.isFinite(second.values[index])
        ? first.values[index] - second.values[index]
        : Number.NaN;
    }
    return { ...first, values, comparisonTimestep: this.params.comparisonTimestep };
  }

  async updateField() {
    if (!this.layer) return;
    const token = ++this.updateToken;
    const status = this.controlPanel.querySelector('.micro-status span');
    status.textContent = 'Loading H' + String(this.params.timestep).padStart(2, '0') + ' field...';
    const field = await this.activeField();
    if (token !== this.updateToken || !field) return;
    const variable = this.inputs.simulation.getVariable(this.params.activeVariable);
    const range = rangeOf(field.values);
    const slice = this.controls.view.value === 'slice'
      ? { axis: this.params.sliceAxis, value: this.params.sliceValue, thickness: this.params.sliceThickness }
      : null;
    if (this.controls.view.value === 'wind' && field.components === 3) {
      this.layer.applyWindField(field, { scale: this.params.windScale, slice });
    } else if (variable.support === 'surface') {
      this.layer.applySurfaceField(field, { colormap: this.params.colormap, range });
    } else {
      this.layer.applyAirField(field, { colormap: this.params.colormap, range, slice });
    }
    this.currentField = field;
    this.currentRange = range;
    this.updateSummary(variable, field, range);
    this.updateLegend(variable, range);
    await this.updateProbe(this.context.get('selectedMicroclimateCell'));
    status.textContent = 'Ready - H' + String(this.params.timestep).padStart(2, '0') + ' - ' + variable.label;
    this.sceneManager.requestRenderBurst?.();
  }

  updateSummary(variable, field, range) {
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Simulation date', this.inputs.simulation.manifest.simulationDate],
      ['Timestep', 'H' + String(this.params.timestep).padStart(2, '0')],
      ['Spatial support', variable.support], ['Variable', variable.label],
      ['Components', variable.components], ['Unit', variable.unit],
      ['Valid cells', range.valid], ['Minimum', formatUrbanValue(range.min, variable.unit)],
      ['Maximum', formatUrbanValue(range.max, variable.unit)],
      ['Comparison', this.params.comparisonMode === 'difference' ? 'Difference from H' + String(this.params.comparisonTimestep).padStart(2, '0') : 'Single timestep']
    ]);
  }

  updateLegend(variable, range) {
    this.legendPanel.querySelector('.urban-legend-content').innerHTML =
      legendGradient({
        label: variable.label,
        gradient: generateCssGradient(this.params.colormap),
        range: formatUrbanValue(range.min, variable.unit) + ' - ' + formatUrbanValue(range.max, variable.unit)
      }) + legendList([
        { label: 'Missing / non-applicable cell', color: '#344252', meta: 'not zero' },
        ...(variable.id === 'evapotranspiration'
          ? [{ label: 'Source-declared unit requires provenance review', color: '#f59e0b', meta: 'quality warning' }]
          : [])
      ]);
  }

  selectCell(pick) {
    if (!pick) return false;
    this.publishSelection('selectedMicroclimateCell', 'microclimateCell', pick.id, {
      cellIndex: pick.cellIndex, support: pick.support
    });
    this.context.set('selectedUrbanLocation', pick.position, { source: this.id });
    this.updateProbe(pick.id);
    return true;
  }

  async updateProbe(cellId) {
    if (!this.chartView || !cellId) {
      if (this.detailPanel) this.detailPanel.querySelector('.urban-detail-content').innerHTML =
        '<div class="empty-state">Select a surface or air cell.</div>';
      return;
    }
    const support = String(cellId).startsWith('air-') ? 'air' : 'surface';
    const variable = this.inputs.simulation.getVariable(this.params.activeVariable);
    if (support !== variable?.support) {
      this.detailPanel.querySelector('.urban-detail-content').innerHTML =
        '<div class="empty-state">The selected cell belongs to a different spatial support.</div>';
      return;
    }
    const index = Number(String(cellId).replace(/^[^0-9]+/, ''));
    const series = await this.inputs.simulation.getCellTimeSeries(cellId, this.params.activeVariable);
    const scalarSeries = series.map((item) => ({
      time: Date.UTC(2021, 6, 15, item.timestep),
      value: Array.isArray(item.value)
        ? Math.hypot(...item.value)
        : item.value
    }));
    this.chartView.setModel({
      title: variable.label + ' - ' + cellId,
      subtitle: '2021-07-15 simulated hourly states',
      metricLabel: variable.label,
      unit: variable.unit,
      series: [{ id: cellId, label: cellId, unit: variable.unit, data: scalarSeries, color: '#38bdf8', primary: true }],
      currentTime: Date.UTC(2021, 6, 15, this.params.timestep),
      comparisonLayout: 'superimposed'
    });
    const offset = index * (this.currentField?.components || 1);
    const value = this.currentField?.components === 3
      ? Array.from(this.currentField.values.subarray(offset, offset + 3))
      : this.currentField?.values[offset];
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = detailRows([
      ['Cell', cellId], ['Support', support], ['Timestep', 'H' + String(this.params.timestep).padStart(2, '0')],
      ['Variable', variable.label], ['Value', Array.isArray(value) ? value.map((item) => formatUrbanValue(item)).join(', ') : formatUrbanValue(value, variable.unit)],
      ['Association', 'Cell-associated simulation field']
    ]);
  }

  togglePlay() {
    if (this.playTimer) {
      clearInterval(this.playTimer);
      this.playTimer = null;
      this.controls.play.textContent = 'Play';
      return;
    }
    this.controls.play.textContent = 'Pause';
    this.playTimer = setInterval(() => {
      this.params.timestep = this.params.timestep >= 23 ? 1 : this.params.timestep + 1;
      this.controls.time.value = String(this.params.timestep);
      this.timelinePanel.querySelector('.micro-time-label').textContent = 'H' + String(this.params.timestep).padStart(2, '0');
      this.context.set('microclimateTimestep', this.params.timestep, { source: this.id });
      this.updateField();
    }, 800);
  }

  onPanelShown(id) {
    if (id === this.id + ':chart') this.chartView?.resizeToContainer?.();
  }

  cleanup() {
    if (this.playTimer) clearInterval(this.playTimer);
    this.chartView?.dispose();
    this.inputs.simulation.clearCache?.();
    this.cleanupSpatial();
  }
}
