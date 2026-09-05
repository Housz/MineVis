import { sampleColor } from '../../../../utils/colors.js';
import { legendGradient, legendList } from '../../../../ui/RuntimeLegends.js';
import { TimeSeriesChartView } from '../../../../ui/charts/TimeSeriesChartView.js';
import { UrbanOperatorBase } from '../shared/UrbanOperatorBase.js';
import { detailRows, formatUrbanValue, urbanPanel } from '../shared/UrbanViews.js';

const YEAR_TIME = (year) => Date.UTC(Number(year), 0, 1);

export class BuildingConsumptionTrendAnalysisRuntime extends UrbanOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      activeMetric: 'districtHeating',
      normalization: 'absolute',
      year: 2018,
      comparisonLayout: 'auto',
      maxComparedItems: 8,
      opacity: 0.92,
      ...(nodeModel.params || {})
    };
  }

  async attach(options) {
    await this.attachBase(options);
    if (!this.inputs.consumption) {
      throw new Error('Building Consumption Trend Analysis requires MeasuredBuildingConsumptionDataset.');
    }
    this.createPanels();
    this.registerContributions();
    this.installControls();
    this.panelsReady = true;
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    const notice = this.inputs.consumption.getQualityNotice();
    this.controlPanel = urbanPanel('Building Consumption Controls', 'urban-consumption-controls', `
      <div class="control-grid urban-control-grid">
        <label>Metric<select class="urban-consumption-metric"></select></label>
        <label>Map year<select class="urban-consumption-year"></select></label>
        <label>Normalization<select class="urban-consumption-normalization">
          <option value="absolute">Absolute</option><option value="per-area">Per gross area</option>
        </select></label>
        <label>Comparison<select class="urban-consumption-layout">
          <option value="auto">Auto</option><option value="superimposed">Overlay</option><option value="small-multiples">Small multiples</option>
        </select></label>
        <label>Opacity<input class="urban-consumption-opacity" type="range" min="0.1" max="1" step="0.02" /></label>
      </div>
      <div class="urban-quality-notice"><strong>HEKA data quality</strong><span>${notice}</span></div>
    `);
    this.chartPanel = urbanPanel(
      'Annual Consumption Trend',
      'urban-consumption-chart chart-panel',
      '<div class="urban-chart-host"></div>'
    );
    this.listPanel = urbanPanel(
      'HEKA Building List',
      'urban-consumption-list',
      '<input class="urban-list-search" type="search" placeholder="Filter 46 matched buildings..." /><div class="urban-building-list"></div>'
    );
    this.detailPanel = urbanPanel(
      'Consumption Detail',
      'urban-consumption-detail',
      '<div class="urban-detail-content"></div>'
    );
    this.legendPanel = urbanPanel(
      'Consumption Legend',
      'urban-consumption-legend',
      '<div class="urban-legend-content"></div>'
    );
    this.chartView = new TimeSeriesChartView(this.chartPanel.querySelector('.urban-chart-host'));
    this.chartView.setCallbacks({
      onPrimaryChange: (id) => this.selectionController.setPrimary(id),
      onHoverChange: (id) => this.selectionController.setHovered(id)
    });
  }

  registerContributions() {
    const register = () => {
      this.registerLayerContribution(`${this.id}:consumption-layer`, '3D Consumption Availability Layer', 'urbanBuildingConsumption');
      this.registerPanelContribution({
        id: `${this.id}:controls`, label: 'Building Consumption Controls', element: this.controlPanel,
        kind: 'control', semanticRole: 'control', objectSystem: 'urbanBuildingConsumption', region: 'right', profile: 'form'
      });
      this.registerPanelContribution({
        id: `${this.id}:chart`, label: 'Annual Consumption Trend Chart', element: this.chartPanel,
        kind: 'chart', semanticRole: 'detail', objectSystem: 'urbanBuildingConsumption', region: 'bottom', profile: 'chart',
        size: { width: 680, height: 300 }
      });
      this.registerPanelContribution({
        id: `${this.id}:list`, label: 'HEKA Building List', element: this.listPanel,
        objectSystem: 'urbanBuildingConsumption', region: 'right', profile: 'table'
      });
      this.registerPanelContribution({
        id: `${this.id}:detail`, label: 'Consumption Detail', element: this.detailPanel,
        objectSystem: 'urbanBuildingConsumption', region: 'right', profile: 'table'
      });
      this.registerPanelContribution({
        id: `${this.id}:legend`, label: 'Consumption Legend', element: this.legendPanel,
        kind: 'legend', semanticRole: 'legend', objectSystem: 'urbanBuildingConsumption', region: 'right', profile: 'table'
      });
    };
    if (typeof this.contributionRegistry.transaction === 'function') this.contributionRegistry.transaction(register);
    else register();
  }

  installControls() {
    const metricSelect = this.controlPanel.querySelector('.urban-consumption-metric');
    const yearSelect = this.controlPanel.querySelector('.urban-consumption-year');
    const normalization = this.controlPanel.querySelector('.urban-consumption-normalization');
    const comparison = this.controlPanel.querySelector('.urban-consumption-layout');
    const opacity = this.controlPanel.querySelector('.urban-consumption-opacity');
    metricSelect.innerHTML = this.inputs.consumption.listMetrics()
      .map((metric) => `<option value="${metric.id}">${metric.label}</option>`).join('');
    yearSelect.innerHTML = this.inputs.consumption.listYears()
      .map((year) => `<option value="${year}">${year}</option>`).join('');
    metricSelect.value = this.params.activeMetric;
    yearSelect.value = String(this.params.year);
    normalization.value = this.params.normalization;
    comparison.value = this.params.comparisonLayout;
    opacity.value = String(this.params.opacity);
    metricSelect.addEventListener('change', () => {
      this.params.activeMetric = metricSelect.value;
      this.nodeModel.params.activeMetric = metricSelect.value;
      this.context.set('activeUrbanEnergyMetric', metricSelect.value, { source: this.id });
      this.updateAll();
    });
    yearSelect.addEventListener('change', () => {
      this.params.year = Number(yearSelect.value);
      this.nodeModel.params.year = this.params.year;
      this.context.set('urbanYear', this.params.year, { source: this.id });
      this.updateAll();
    });
    normalization.addEventListener('change', () => {
      this.params.normalization = normalization.value;
      this.nodeModel.params.normalization = normalization.value;
      this.updateAll();
    });
    comparison.addEventListener('change', () => {
      this.params.comparisonLayout = comparison.value;
      this.chartView.setComparisonLayout(comparison.value);
    });
    opacity.addEventListener('input', () => this.layer.setOpacity(Number(opacity.value)));
    this.listPanel.querySelector('.urban-list-search').addEventListener('input', (event) => {
      this.renderBuildingList(event.target.value);
    });
    this.listPanel.querySelector('.urban-building-list').addEventListener('click', (event) => {
      const row = event.target.closest('[data-building-id]');
      if (!row) return;
      const checkbox = event.target.matches('input[type="checkbox"]');
      this.selectionController.applyPointerSelection(row.dataset.buildingId, event, {
        orderedIds: this.inputs.consumption.listBuildingIds(), checkbox
      });
    });
  }

  normalizedValue(buildingId, year = this.params.year, metricId = this.params.activeMetric) {
    const value = this.inputs.consumption.getValue(buildingId, year, metricId);
    if (!Number.isFinite(value)) return null;
    if (this.params.normalization !== 'per-area') return value;
    const area = this.inputs.building.getBuilding(buildingId)?.grossArea;
    return Number.isFinite(area) && area > 0 ? value / area : null;
  }

  metricUnit() {
    const metric = this.inputs.consumption.getMetric(this.params.activeMetric);
    return this.params.normalization === 'per-area' ? `${metric?.unit || ''}/m2` : metric?.unit || '';
  }

  updateAll() {
    this.updateLayer();
    this.renderBuildingList(this.listPanel.querySelector('.urban-list-search').value);
    this.updateSelectionViews(this.selectionController.getState());
    this.updateLegend();
  }

  updateLayer() {
    const values = this.inputs.consumption.listBuildingIds()
      .map((id) => this.normalizedValue(id)).filter(Number.isFinite);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    this.currentRange = { min, max };
    this.layer.setFeatureStyles((building) => {
      const value = this.normalizedValue(building.buildingId);
      if (!Number.isFinite(value)) return { color: '#64748b', opacity: 0.1 };
      return { color: sampleColor('viridis', (value - min) / ((max - min) || 1)), opacity: 1 };
    });
    this.sceneManager.requestRenderBurst?.();
  }

  renderBuildingList(query = '') {
    const needle = String(query || '').trim().toLowerCase();
    const selection = this.selectionController.getState();
    const colors = this.selectionController.colorsFor(selection.ids);
    const rows = this.inputs.consumption.listBuildingIds()
      .map((id) => this.inputs.building.getBuilding(id))
      .filter(Boolean)
      .filter((building) => !needle || `${building.buildingId} ${building.address || ''}`.toLowerCase().includes(needle));
    this.listPanel.querySelector('.urban-building-list').innerHTML = rows.map((building) => {
      const selected = selection.ids.includes(building.buildingId);
      const primary = selection.primaryId === building.buildingId;
      return `<button type="button" class="urban-building-row${selected ? ' selected' : ''}${primary ? ' primary' : ''}" data-building-id="${building.buildingId}">
        <input type="checkbox" tabindex="-1" ${selected ? 'checked' : ''} />
        <i style="--selection-color:${colors[building.buildingId] || '#64748b'}"></i>
        <span><strong>${building.address || building.buildingId}</strong><small>${building.buildingId}</small></span>
      </button>`;
    }).join('') || '<div class="empty-state">No matching HEKA buildings.</div>';
  }

  updateSelectionViews(selection) {
    if (!this.chartView || !this.detailPanel) return;
    this.renderBuildingList(this.listPanel.querySelector('.urban-list-search')?.value || '');
    const metric = this.inputs.consumption.getMetric(this.params.activeMetric);
    const unit = this.metricUnit();
    const series = selection.ids.map((id) => {
      const building = this.inputs.building.getBuilding(id);
      const data = this.inputs.consumption.getSeries(id, metric.id).map((item) => ({
        time: YEAR_TIME(item.year),
        value: this.normalizedValue(id, item.year, metric.id)
      }));
      return {
        id,
        label: building?.address || id,
        color: this.selectionController.colorFor(id),
        primary: selection.primaryId === id,
        unit,
        data
      };
    });
    this.chartView.setModel({
      title: metric?.label || 'Measured Consumption',
      subtitle: series.length ? 'HEKA 2015-2018' : 'Select buildings in 3D or the list',
      metricLabel: this.params.normalization === 'per-area' ? `${metric?.label} per gross area` : metric?.label,
      unit,
      comparisonLayout: this.params.comparisonLayout,
      series
    });
    const id = selection.primaryId;
    const building = id ? this.inputs.building.getBuilding(id) : null;
    const first = id ? this.normalizedValue(id, 2015) : null;
    const last = id ? this.normalizedValue(id, 2018) : null;
    const change = Number.isFinite(first) && first !== 0 && Number.isFinite(last)
      ? ((last - first) / first) * 100 : null;
    this.detailPanel.querySelector('.urban-detail-content').innerHTML = building
      ? detailRows([
          ['Building', building.address || building.buildingId],
          ['Building ID', building.buildingId],
          [`${this.params.year} ${metric?.label}`, formatUrbanValue(this.normalizedValue(id), unit)],
          ['2015 to 2018 change', Number.isFinite(change) ? `${change.toFixed(1)}%` : 'No comparable values'],
          ['Gross area', formatUrbanValue(building.grossArea, 'm2')],
          ['Data status', this.inputs.consumption.hasBuilding(id) ? 'HEKA matched record' : 'No HEKA record'],
          ['Provenance', this.inputs.consumption.getQualityNotice()]
        ])
      : '<div class="empty-state">Select a building in 3D or the HEKA list.</div>';
  }

  updateLegend() {
    const metric = this.inputs.consumption.getMetric(this.params.activeMetric);
    const host = this.legendPanel.querySelector('.urban-legend-content');
    host.innerHTML = legendGradient({
      label: `${this.params.year} ${metric?.label || ''}`,
      gradient: 'linear-gradient(90deg,#440154,#31688e,#35b779,#fde725)',
      range: `${formatUrbanValue(this.currentRange?.min, this.metricUnit())} - ${formatUrbanValue(this.currentRange?.max, this.metricUnit())}`
    }) + legendList([{ label: 'No HEKA data', color: '#64748b', meta: 'missing' }]);
  }

  onPanelShown(id) {
    if (id === `${this.id}:chart`) requestAnimationFrame(() => this.chartView?.resizeToContainer());
  }

  cleanup() {
    this.chartView?.dispose();
    this.cleanupUrbanBase();
  }
}
