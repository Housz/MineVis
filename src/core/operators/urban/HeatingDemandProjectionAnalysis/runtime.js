import { sampleColor } from '../../../../utils/colors.js';
import { generateCssGradient } from '../../../../utils/colors.js';
import { legendGradient, legendList } from '../../../../ui/RuntimeLegends.js';
import { TimeSeriesChartView } from '../../../../ui/charts/TimeSeriesChartView.js';
import { UrbanOperatorBase } from '../shared/UrbanOperatorBase.js';
import { detailRows, formatUrbanValue, urbanPanel } from '../shared/UrbanViews.js';

const MONTH_LABEL = (month) => month.charAt(0).toUpperCase() + month.slice(1);
const YEAR_TIME = (year) => Date.UTC(Number(year), 0, 1);
const MONTH_TIME = (monthIndex) => Date.UTC(2020, monthIndex, 1);

export class HeatingDemandProjectionAnalysisRuntime extends UrbanOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      year: 2050,
      displayMode: 'annual',
      month: 'january',
      demandMetric: 'absolute',
      colormap: 'heat',
      comparisonLayout: 'auto',
      maxComparedItems: 8,
      opacity: 0.92,
      ...(nodeModel.params || {})
    };
  }

  async attach(options) {
    await this.attachBase(options);
    if (!this.inputs.projection) {
      throw new Error('Heating Demand Projection Analysis requires BuildingHeatingDemandProjectionDataset.');
    }
    this.createPanels();
    this.registerContributions();
    this.installControls();
    this.panelsReady = true;
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.controlPanel = urbanPanel('Heating Demand Projection Controls', 'urban-projection-controls', `
      <div class="control-grid urban-control-grid">
        <label>Year<select class="urban-projection-year"></select></label>
        <label>Map mode<select class="urban-projection-mode">
          <option value="annual">Annual Heat + DHW</option><option value="monthly">Monthly Space Heating</option>
        </select></label>
        <label class="urban-projection-month-row">Month<select class="urban-projection-month"></select></label>
        <label>Metric<select class="urban-projection-metric">
          <option value="absolute">Absolute demand</option><option value="per-area">Demand per gross area</option><option value="change-from-2020">Change from 2020</option>
        </select></label>
        <label>Color map<select class="urban-projection-colormap">
          <option value="heat">Heat</option><option value="viridis">Viridis</option><option value="rainbow">Rainbow</option>
        </select></label>
        <label>Comparison<select class="urban-projection-layout">
          <option value="auto">Auto</option><option value="superimposed">Overlay</option><option value="small-multiples">Small multiples</option>
        </select></label>
        <label>Opacity<input class="urban-projection-opacity" type="range" min="0.1" max="1" step="0.02" /></label>
      </div>
      <div class="urban-quality-notice"><strong>Published estimate</strong><span>This operator analyzes an existing model trajectory; it does not run a forecasting simulation.</span></div>
    `);
    this.annualChartPanel = urbanPanel('Annual Projection Trend', 'urban-projection-annual chart-panel', '<div class="urban-chart-host"></div>');
    this.monthlyChartPanel = urbanPanel('Monthly Heating Profile', 'urban-projection-monthly chart-panel', '<div class="urban-chart-host"></div>');
    this.detailPanel = urbanPanel('Projection Detail', 'urban-projection-detail', '<div class="urban-detail-content"></div>');
    this.summaryPanel = urbanPanel('Projection Summary', 'urban-projection-summary', '<div class="urban-summary-content"></div>');
    this.legendPanel = urbanPanel('Heating Demand Legend', 'urban-projection-legend', '<div class="urban-legend-content"></div>');
    this.annualChart = new TimeSeriesChartView(this.annualChartPanel.querySelector('.urban-chart-host'));
    this.monthlyChart = new TimeSeriesChartView(this.monthlyChartPanel.querySelector('.urban-chart-host'));
    const callbacks = {
      onPrimaryChange: (id) => this.selectionController.setPrimary(id),
      onHoverChange: (id) => this.selectionController.setHovered(id)
    };
    this.annualChart.setCallbacks(callbacks);
    this.monthlyChart.setCallbacks(callbacks);
  }

  registerContributions() {
    const register = () => {
      this.registerLayerContribution(`${this.id}:projection-layer`, '3D Heating Demand Projection Layer', 'urbanHeatingDemandProjection');
      this.registerPanelContribution({ id: `${this.id}:controls`, label: 'Heating Demand Projection Controls', element: this.controlPanel, kind: 'control', semanticRole: 'control', objectSystem: 'urbanHeatingDemandProjection', region: 'right', profile: 'form' });
      this.registerPanelContribution({ id: `${this.id}:annual-chart`, label: 'Annual Projection Trend Chart', element: this.annualChartPanel, kind: 'chart', semanticRole: 'detail', objectSystem: 'urbanHeatingDemandProjection', region: 'bottom', profile: 'chart', size: { width: 680, height: 290 } });
      this.registerPanelContribution({ id: `${this.id}:monthly-chart`, label: 'Monthly Heating Profile Chart', element: this.monthlyChartPanel, kind: 'chart', semanticRole: 'detail', objectSystem: 'urbanHeatingDemandProjection', region: 'bottom', profile: 'chart', size: { width: 680, height: 290 } });
      this.registerPanelContribution({ id: `${this.id}:detail`, label: 'Projection Detail', element: this.detailPanel, objectSystem: 'urbanHeatingDemandProjection', region: 'right' });
      this.registerPanelContribution({ id: `${this.id}:summary`, label: 'Projection Summary', element: this.summaryPanel, objectSystem: 'urbanHeatingDemandProjection', region: 'right' });
      this.registerPanelContribution({ id: `${this.id}:legend`, label: 'Heating Demand Legend', element: this.legendPanel, kind: 'legend', semanticRole: 'legend', objectSystem: 'urbanHeatingDemandProjection', region: 'right' });
    };
    if (typeof this.contributionRegistry.transaction === 'function') this.contributionRegistry.transaction(register);
    else register();
  }

  installControls() {
    const years = this.inputs.projection.listYears();
    const months = this.inputs.projection.listMonths();
    const year = this.controlPanel.querySelector('.urban-projection-year');
    const mode = this.controlPanel.querySelector('.urban-projection-mode');
    const month = this.controlPanel.querySelector('.urban-projection-month');
    const metric = this.controlPanel.querySelector('.urban-projection-metric');
    const colormap = this.controlPanel.querySelector('.urban-projection-colormap');
    const comparison = this.controlPanel.querySelector('.urban-projection-layout');
    const opacity = this.controlPanel.querySelector('.urban-projection-opacity');
    year.innerHTML = years.map((value) => `<option value="${value}">${value}</option>`).join('');
    month.innerHTML = months.map((value) => `<option value="${value}">${MONTH_LABEL(value)}</option>`).join('');
    if (!years.includes(Number(this.params.year))) this.params.year = years.at(-1);
    year.value = String(this.params.year);
    mode.value = this.params.displayMode;
    month.value = this.params.month;
    metric.value = this.params.demandMetric;
    colormap.value = this.params.colormap;
    comparison.value = this.params.comparisonLayout;
    opacity.value = String(this.params.opacity);
    const commit = () => {
      this.nodeModel.params = { ...this.nodeModel.params, ...this.params };
      this.context.batch(() => {
        this.context.set('urbanYear', this.params.year, { source: this.id });
        this.context.set('urbanMonth', this.params.displayMode === 'monthly' ? this.params.month : null, { source: this.id });
        this.context.set('activeUrbanEnergyMetric', this.params.displayMode === 'annual' ? 'annualHeatDhwDemand' : `${this.params.month}SpaceHeatingDemand`, { source: this.id });
      }, { source: this.id });
      this.updateAll();
    };
    year.addEventListener('change', () => { this.params.year = Number(year.value); commit(); });
    mode.addEventListener('change', () => { this.params.displayMode = mode.value; commit(); });
    month.addEventListener('change', () => { this.params.month = month.value; commit(); });
    metric.addEventListener('change', () => { this.params.demandMetric = metric.value; commit(); });
    colormap.addEventListener('change', () => { this.params.colormap = colormap.value; commit(); });
    comparison.addEventListener('change', () => {
      this.params.comparisonLayout = comparison.value;
      this.annualChart.setComparisonLayout(comparison.value);
      this.monthlyChart.setComparisonLayout(comparison.value);
    });
    opacity.addEventListener('input', () => this.layer.setOpacity(Number(opacity.value)));
  }

  rawValue(buildingId, year = this.params.year, mode = this.params.displayMode, month = this.params.month) {
    if (mode === 'annual') return this.inputs.projection.getAnnualValue(buildingId, year);
    return this.inputs.projection.getMonthlyProfile(buildingId, year).find((item) => item.month === month)?.value ?? null;
  }

  displayValue(buildingId, year = this.params.year, mode = this.params.displayMode, month = this.params.month) {
    const value = this.rawValue(buildingId, year, mode, month);
    if (!Number.isFinite(value)) return null;
    if (this.params.demandMetric === 'absolute') return value;
    if (this.params.demandMetric === 'per-area') {
      const area = this.inputs.building.getBuilding(buildingId)?.grossArea;
      return Number.isFinite(area) && area > 0 ? value / area : null;
    }
    const baseline = this.rawValue(buildingId, 2020, mode, month);
    return Number.isFinite(baseline) && baseline !== 0 ? ((value - baseline) / baseline) * 100 : null;
  }

  unit() {
    if (this.params.demandMetric === 'change-from-2020') return '%';
    return this.params.demandMetric === 'per-area' ? 'kWh/m2' : 'kWh';
  }

  updateAll() {
    this.controlPanel.querySelector('.urban-projection-month-row').hidden = this.params.displayMode !== 'monthly';
    this.updateLayer();
    this.updateSummary();
    this.updateLegend();
    this.updateSelectionViews(this.selectionController.getState());
  }

  updateLayer() {
    const ids = this.inputs.projection.listBuildingIds();
    const values = ids.map((id) => this.displayValue(id)).filter(Number.isFinite);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    this.currentRange = { min, max };
    this.layer.setFeatureStyles((building) => {
      const state = this.inputs.projection.getValueState(
        building.buildingId,
        this.params.year,
        this.params.displayMode === 'annual' ? 'annual' : this.params.month
      );
      if (state.status === 'missing') return { color: '#64748b', opacity: 0.08 };
      if (state.status === 'recorded-zero') return { color: '#1e293b', opacity: 0.72 };
      const value = this.displayValue(building.buildingId);
      if (!Number.isFinite(value)) return { color: '#64748b', opacity: 0.12 };
      return { color: sampleColor(this.params.colormap, (value - min) / ((max - min) || 1)), opacity: 1 };
    });
    this.sceneManager.requestRenderBurst?.();
  }

  updateSummary() {
    const ids = this.inputs.projection.listBuildingIds();
    const missing = ids.filter((id) => !Number.isFinite(this.displayValue(id))).length;
    const zero = ids.filter((id) => this.inputs.projection.getValueState(
      id, this.params.year, this.params.displayMode === 'annual' ? 'annual' : this.params.month
    ).status === 'recorded-zero').length;
    this.summaryPanel.querySelector('.urban-summary-content').innerHTML = detailRows([
      ['Year', this.params.year],
      ['Metric semantics', this.params.displayMode === 'annual' ? 'Heat + domestic hot water demand' : `${MONTH_LABEL(this.params.month)} space-heating demand`],
      ['Projection buildings', ids.length],
      ['Recorded zero', zero],
      ['Missing / not normalizable', missing],
      ['Minimum', formatUrbanValue(this.currentRange.min, this.unit())],
      ['Maximum', formatUrbanValue(this.currentRange.max, this.unit())],
      ['Scenario', this.inputs.projection.listScenarioIds().join(', ')]
    ]);
  }

  updateLegend() {
    const semantics = this.params.displayMode === 'annual'
      ? 'Heat + DHW demand' : `${MONTH_LABEL(this.params.month)} space heating`;
    this.legendPanel.querySelector('.urban-legend-content').innerHTML = legendGradient({
      label: `${this.params.year} ${semantics}`,
      gradient: generateCssGradient(this.params.colormap),
      range: `${formatUrbanValue(this.currentRange.min, this.unit())} - ${formatUrbanValue(this.currentRange.max, this.unit())}`
    }) + legendList([
      { label: 'Recorded zero', color: '#1e293b', meta: '0' },
      { label: 'No projection', color: '#64748b', meta: 'missing' }
    ]);
  }

  updateSelectionViews(selection) {
    if (!this.annualChart || !this.monthlyChart || !this.detailPanel) return;
    const unit = this.unit();
    const annualSeries = selection.ids.map((id) => ({
      id,
      label: this.inputs.building.getBuilding(id)?.address || id,
      color: this.selectionController.colorFor(id),
      primary: selection.primaryId === id,
      unit,
      data: this.inputs.projection.getAnnualSeries(id).map((item) => ({
        time: YEAR_TIME(item.year), value: this.displayValue(id, item.year, 'annual')
      }))
    }));
    const monthlySeries = selection.ids.map((id) => ({
      id,
      label: this.inputs.building.getBuilding(id)?.address || id,
      color: this.selectionController.colorFor(id),
      primary: selection.primaryId === id,
      unit,
      data: this.inputs.projection.getMonthlyProfile(id, this.params.year).map((item, index) => ({
        time: MONTH_TIME(index), value: this.displayValue(id, this.params.year, 'monthly', item.month)
      }))
    }));
    this.annualChart.setModel({
      title: 'Annual Heating-demand Projection',
      subtitle: annualSeries.length ? 'Published 2020-2050 estimate; Heat + DHW' : 'Select buildings in 3D',
      metricLabel: 'Heat + DHW demand', unit,
      comparisonLayout: this.params.comparisonLayout, series: annualSeries
    });
    this.monthlyChart.setModel({
      title: `${this.params.year} Monthly Heating Profile`,
      subtitle: monthlySeries.length ? 'Space-heating demand only' : 'Select buildings in 3D',
      metricLabel: 'Space-heating demand', unit,
      comparisonLayout: this.params.comparisonLayout, series: monthlySeries
    });
    const id = selection.primaryId;
    const building = id ? this.inputs.building.getBuilding(id) : null;
    const baseline = id ? this.displayValue(id, 2020, 'annual') : null;
    const current = id ? this.displayValue(id, this.params.year) : null;
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = building
      ? detailRows([
          ['Building', building.address || building.buildingId],
          ['Building ID', building.buildingId],
          ['Displayed value', formatUrbanValue(current, unit)],
          ['2020 annual baseline', formatUrbanValue(baseline, unit)],
          ['Gross area', formatUrbanValue(building.grossArea, 'm2')],
          ['Annual semantics', 'Heat + domestic hot water demand'],
          ['Monthly semantics', 'Space-heating demand'],
          ['Scenario', 'Published estimate']
        ])
      : '<div class="empty-state">Select a building in 3D.</div>';
  }

  onPanelShown(id) {
    if (id === `${this.id}:annual-chart`) requestAnimationFrame(() => this.annualChart?.resizeToContainer());
    if (id === `${this.id}:monthly-chart`) requestAnimationFrame(() => this.monthlyChart?.resizeToContainer());
  }

  cleanup() {
    this.annualChart?.dispose();
    this.monthlyChart?.dispose();
    this.cleanupUrbanBase();
  }
}
