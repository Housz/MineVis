import { legendGradient, legendList } from '../../../../ui/RuntimeLegends.js';
import { PowerOperatorBase } from '../shared/PowerOperatorBase.js';
import { PowerNetworkView } from '../shared/PowerNetworkView.js';
import { detailRows, formatPowerValue, metricColor, powerPanel } from '../shared/PowerViews.js';

const METRICS = {
  topology: { label: 'Topology', unit: '', target: 'branch' },
  vm: { label: 'Voltage Magnitude', unit: 'p.u.', target: 'bus' },
  va: { label: 'Voltage Angle', unit: 'deg', target: 'bus' },
  pf: { label: 'Active Power Flow', unit: 'MW', target: 'branch' },
  qf: { label: 'Reactive Power Flow', unit: 'Mvar', target: 'branch' },
  loadingRatio: { label: 'Branch Loading', unit: '%', target: 'branch' }
};

function finiteExtent(values) {
  const numeric = values.map(Number).filter(Number.isFinite);
  return numeric.length ? { min: Math.min(...numeric), max: Math.max(...numeric), values: numeric } : { min: 0, max: 1, values: [] };
}

function histogram(values, unit) {
  const extent = finiteExtent(values);
  if (!extent.values.length) return '<div class="empty-state">No numeric values.</div>';
  const bins = 16;
  const width = (extent.max - extent.min) / bins || 1;
  const counts = Array.from({ length: bins }, () => 0);
  extent.values.forEach((value) => counts[Math.min(bins - 1, Math.floor((value - extent.min) / width))] += 1);
  const peak = Math.max(...counts, 1);
  return '<div class="power-histogram">' + counts.map((count, index) =>
    '<span style="height:' + (count / peak * 100) + '%" title="' + formatPowerValue(extent.min + index * width, unit, 2) + ': ' + count + '"></span>'
  ).join('') + '</div><div class="power-histogram-range"><span>' + formatPowerValue(extent.min, unit, 2) + '</span><span>' + formatPowerValue(extent.max, unit, 2) + '</span></div>';
}

export class PowerFlowDistributionAnalysisRuntime extends PowerOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = { metric: 'loadingRatio', comparisonMode: 'active', showLabels: true, ...(nodeModel.params || {}) };
  }

  async attach(options) {
    this.attachPower(options);
    if (!this.inputs.network) throw new Error('Power Flow Distribution Analysis requires PowerNetworkDataset.');
    this.createPanels();
    this.registerContributions();
    const common = {
      onSelectBus: (bus) => this.selectBus(bus),
      onSelectBranch: (branch) => this.selectBranch(branch),
      onBlank: () => this.clearSelection()
    };
    this.viewA = this.trackView(new PowerNetworkView(this.networkPanel.querySelector('.power-flow-view-a'), this.inputs.network, common));
    this.viewB = this.trackView(new PowerNetworkView(this.networkPanel.querySelector('.power-flow-view-b'), this.inputs.network, common));
    this.viewA.onViewportChange = (state) => this.viewB.setViewport(state, { silent: true });
    this.viewB.onViewportChange = (state) => this.viewA.setViewport(state, { silent: true });
    this.installControls();
    const input = this.inputs.flowState;
    if (input?.subscribe) {
      this.track(input.subscribe((dataset) => this.setDataset(dataset)));
    }
    this.flowState = input?.peekDataset?.() || input?.getDataset?.() || (input?.semanticClass === 'PowerFlowState' ? input : null);
    this.track(this.context.subscribe('selectedPowerBus', () => this.applySelection(), { immediate: true }));
    this.track(this.context.subscribe('selectedPowerBranch', () => this.applySelection(), { immediate: true }));
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.networkPanel = powerPanel('Power Flow Network', 'power-flow-network',
      '<div class="power-flow-comparison"><div class="power-flow-view power-flow-view-a"></div><div class="power-flow-view power-flow-view-b"></div></div>');
    this.controlPanel = powerPanel('Power Flow Distribution Controls', 'power-flow-controls',
      '<div class="control-grid power-control-grid">' +
      '<label>Metric<select class="power-flow-metric">' +
      Object.entries(METRICS).map(([id, item]) => '<option value="' + id + '">' + item.label + '</option>').join('') +
      '</select></label>' +
      '<label>Comparison<select class="power-comparison-mode"><option value="active">Active</option><option value="baseline">Baseline</option><option value="difference">Difference</option><option value="side-by-side">Side-by-side</option></select></label>' +
      '<label class="runtime-checkbox"><input class="power-flow-labels" type="checkbox"> Show bus labels</label>' +
      '</div>');
    this.chartPanel = powerPanel('Power Flow Distribution Chart', 'power-flow-chart', '<div class="power-chart-content"></div>');
    this.violationsPanel = powerPanel('Power System Violations', 'power-flow-violations', '<div class="power-violations-content"></div>');
    this.detailPanel = powerPanel('Power Flow Entity Detail', 'power-flow-detail', '<div class="power-detail-content"></div>');
    this.legendPanel = powerPanel('Power Flow Legend', 'power-flow-legend', '<div class="power-legend-content"></div>');
    this.summaryPanel = powerPanel('Power Flow Scenario Summary', 'power-flow-summary', '<div class="power-summary-content"></div>');
  }

  registerContributions() {
    [
      ['network', 'Power Flow Network', this.networkPanel, 'topology-view', 'detail', 'center', 'canvas', { width: 820, height: 500 }],
      ['controls', 'Power Flow Distribution Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      ['chart', 'Power Flow Distribution Chart', this.chartPanel, 'chart', 'detail', 'bottom', 'chart', { width: 620, height: 250 }],
      ['violations', 'Power System Violations', this.violationsPanel, 'panel', 'detail', 'bottom', 'table'],
      ['detail', 'Power Flow Entity Detail', this.detailPanel, 'panel', 'detail', 'right', 'table'],
      ['legend', 'Power Flow Legend', this.legendPanel, 'legend', 'legend', 'right', 'table'],
      ['summary', 'Power Flow Scenario Summary', this.summaryPanel, 'panel', 'detail', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile, size]) => this.registerPanelContribution({
      id: this.id + ':' + suffix, label, element, kind, semanticRole: role,
      objectSystem: 'powerFlowState', region, profile, size
    }));
  }

  installControls() {
    const metric = this.controlPanel.querySelector('.power-flow-metric');
    const comparison = this.controlPanel.querySelector('.power-comparison-mode');
    const labels = this.controlPanel.querySelector('.power-flow-labels');
    metric.value = this.params.metric;
    comparison.value = this.params.comparisonMode;
    labels.checked = Boolean(this.params.showLabels);
    metric.addEventListener('change', () => {
      this.params.metric = metric.value;
      this.context.set('activePowerMetric', this.params.metric, { source: this.id });
      this.updateAll();
    });
    comparison.addEventListener('change', () => {
      this.params.comparisonMode = comparison.value;
      this.updateAll();
    });
    labels.addEventListener('change', () => {
      this.params.showLabels = labels.checked;
      this.updateViews();
    });
    this.violationsPanel.addEventListener('click', (event) => {
      const button = event.target.closest('[data-power-entity]');
      if (!button) return;
      if (button.dataset.powerType === 'bus') this.selectBus(this.inputs.network.getBus(button.dataset.powerEntity));
      else this.selectBranch(this.inputs.network.getBranch(button.dataset.powerEntity));
    });
  }

  setDataset(dataset) {
    if (!dataset || dataset.semanticClass !== 'PowerFlowState') return;
    this.flowState = dataset;
    this.updateAll();
  }

  metricRows(key, metric = this.params.metric) {
    if (!this.flowState || metric === 'topology') return [];
    if (this.params.comparisonMode === 'difference') {
      return [...this.flowState.getComparison(metric)].map(([id, value]) => ({ id, value }));
    }
    const scenario = this.flowState.getScenario(key);
    const source = METRICS[metric].target === 'bus' ? scenario.busResults : scenario.branchResults;
    const idKey = METRICS[metric].target === 'bus' ? 'busId' : 'branchId';
    return (source || []).map((row) => ({ id: row[idKey], value: row[metric], row }));
  }

  styleView(view, key) {
    const metric = this.params.metric;
    const rows = this.metricRows(key, metric);
    const values = new Map(rows.map((row) => [row.id, row.value]));
    const extent = finiteExtent(rows.map((row) => row.value));
    const scenario = this.flowState?.getScenario(key);
    view.setEncoding({
      showLabels: this.params.showLabels,
      busStyle: (bus) => {
        if (!this.flowState || !['vm', 'va'].includes(metric)) {
          return { fill: bus.busType === 'REF' ? '#f97316' : bus.busType === 'PV' ? '#22c55e' : '#38bdf8', stroke: '#e2e8f0' };
        }
        const value = values.get(bus.id);
        const state = this.flowState.getBusState(bus.id, key);
        return {
          fill: metricColor(value, extent.min, extent.max, metric === 'va' || this.params.comparisonMode === 'difference' ? ['#2563eb', '#93c5fd', '#fbbf24', '#ef4444'] : undefined),
          stroke: state?.violation ? '#ef4444' : '#e2e8f0'
        };
      },
      branchStyle: (branch) => {
        const state = scenario?.branchResults?.find((row) => row.branchId === branch.id);
        if (metric === 'topology' || ['vm', 'va'].includes(metric) || !this.flowState) {
          return { stroke: Number(state?.status ?? branch.status) === 1 ? '#64748b' : '#ef4444', width: 2, opacity: 0.9, dashed: Number(state?.status ?? branch.status) !== 1 };
        }
        const value = values.get(branch.id);
        if (metric === 'loadingRatio') {
          const color = value == null ? '#64748b' : value > 1 ? '#ef4444' : value >= 0.8 ? '#f59e0b' : '#22c55e';
          return { stroke: color, width: value == null ? 2 : 2 + Math.min(5, Math.abs(value) * 3), opacity: 0.95, dashed: Number(state?.status) !== 1 };
        }
        const maxMagnitude = Math.max(Math.abs(extent.min), Math.abs(extent.max), 1);
        return {
          stroke: metricColor(value, -maxMagnitude, maxMagnitude, ['#2563eb', '#60a5fa', '#f59e0b', '#ef4444']),
          width: 1.5 + Math.min(6, Math.abs(Number(value) || 0) / maxMagnitude * 5),
          opacity: 0.92,
          direction: Number(value) >= 0 ? 1 : -1,
          dashed: Number(state?.status) !== 1
        };
      }
    });
  }

  updateViews() {
    const sideBySide = this.params.comparisonMode === 'side-by-side';
    this.networkPanel.classList.toggle('is-side-by-side', sideBySide);
    this.viewB.container.style.display = sideBySide ? '' : 'none';
    if (!this.flowState) {
      this.viewA.setEncoding({ showLabels: this.params.showLabels });
      return;
    }
    const primaryKey = this.params.comparisonMode === 'baseline' ? 'baseline' : 'active';
    this.styleView(this.viewA, primaryKey);
    if (sideBySide) this.styleView(this.viewB, 'active');
    this.applySelection();
  }

  updateChart() {
    if (!this.flowState) {
      this.chartPanel.querySelector('.power-chart-content').innerHTML = '<div class="empty-state">Run a successful scenario to publish Power Flow State.</div>';
      return;
    }
    const key = this.params.comparisonMode === 'baseline' ? 'baseline' : 'active';
    const metric = METRICS[this.params.metric];
    const values = this.metricRows(key).map((row) => this.params.metric === 'loadingRatio' && row.value != null ? row.value * 100 : row.value);
    this.chartPanel.querySelector('.power-chart-content').innerHTML =
      '<div class="power-chart-heading"><strong>' + metric.label + '</strong><span>' + (this.params.comparisonMode === 'difference' ? 'Active minus baseline' : key) + '</span></div>' +
      histogram(values, metric.unit);
  }

  updateViolations() {
    if (!this.flowState) {
      this.violationsPanel.querySelector('.power-violations-content').innerHTML = '<div class="empty-state">No Power Flow State.</div>';
      return;
    }
    const violations = this.flowState.getViolations('active');
    const rows = [
      ...violations.voltage.map((item) => ({ id: item.busId, type: 'bus', label: 'Voltage', value: formatPowerValue(item.vm, 'p.u.') })),
      ...violations.loading.map((item) => ({ id: item.branchId, type: 'branch', label: 'Loading', value: formatPowerValue(item.loadingRatio * 100, '%', 1) }))
    ];
    this.violationsPanel.querySelector('.power-violations-content').innerHTML = rows.length
      ? '<div class="power-violation-list">' + rows.map((row) =>
          '<button type="button" data-power-entity="' + row.id + '" data-power-type="' + row.type + '"><span>' + row.id + '</span><strong>' + row.label + ' - ' + row.value + '</strong></button>'
        ).join('') + '</div>'
      : '<div class="empty-state">No active voltage or rated-branch violations.</div>';
  }

  updateSummary() {
    if (!this.flowState) {
      this.summaryPanel.querySelector('.power-summary-content').innerHTML = '<div class="empty-state">Waiting for semantic Power Flow State output.</div>';
      return;
    }
    const active = this.flowState.active;
    this.summaryPanel.querySelector('.power-summary-content').innerHTML = detailRows([
      ['Scenario', active.scenario.scenarioId], ['Load scale', Number(active.scenario.loadScale).toFixed(2) + 'x'],
      ['Outage branch', active.scenario.outageBranchId || 'None'],
      ['Execution', active.engine.executionMode === 'live' ? 'Live MATPOWER' : 'Precomputed MATPOWER Result'],
      ['Minimum Vm', formatPowerValue(active.summary.minimumVm, 'p.u.')],
      ['Maximum loading', formatPowerValue(active.summary.maximumLoadingRatio * 100, '%', 2)],
      ['Overloaded branches', active.summary.overloadedBranchCount],
      ['Dataset revision', this.flowState.revision]
    ]);
  }

  updateLegend() {
    const metric = METRICS[this.params.metric];
    if (this.params.metric === 'loadingRatio') {
      this.legendPanel.querySelector('.power-legend-content').innerHTML = legendList([
        { label: 'Normal (<80%)', color: '#22c55e', marker: 'line' },
        { label: 'Warning (80-100%)', color: '#f59e0b', marker: 'line' },
        { label: 'Violation (>100%)', color: '#ef4444', marker: 'line' },
        { label: 'Unbounded / no rateA', color: '#64748b', marker: 'line' },
        { label: 'Out of service', color: '#ef4444', marker: 'line' }
      ]);
    } else if (this.params.metric === 'topology') {
      this.legendPanel.querySelector('.power-legend-content').innerHTML = legendList([
        { label: 'Reference bus', color: '#f97316', marker: 'dot' },
        { label: 'PV bus', color: '#22c55e', marker: 'dot' },
        { label: 'PQ bus', color: '#38bdf8', marker: 'dot' },
        { label: 'Branch', color: '#64748b', marker: 'line' }
      ]);
    } else {
      this.legendPanel.querySelector('.power-legend-content').innerHTML = legendGradient({
        label: metric.label,
        range: metric.unit,
        gradient: 'linear-gradient(90deg,#2563eb,#60a5fa,#f59e0b,#ef4444)'
      });
    }
  }

  selectBus(bus) {
    if (!bus) return false;
    this.context.batch(() => {
      this.context.set('selectedPowerBranch', null, { source: this.id });
      this.publishSelection('selectedPowerBus', 'powerBus', bus.id);
    }, { source: this.id });
    this.applySelection();
    return true;
  }

  selectBranch(branch) {
    if (!branch) return false;
    this.context.batch(() => {
      this.context.set('selectedPowerBus', null, { source: this.id });
      this.publishSelection('selectedPowerBranch', 'powerBranch', branch.id);
    }, { source: this.id });
    this.applySelection();
    return true;
  }

  applySelection() {
    const busId = this.context.get('selectedPowerBus');
    const branchId = this.context.get('selectedPowerBranch');
    const neighborBusIds = busId ? this.inputs.network.getNeighbors(busId, { activeOnly: true }).map((row) => row.busId) : [];
    this.viewA?.setSelection({ busId, branchId, neighborBusIds });
    this.viewB?.setSelection({ busId, branchId, neighborBusIds });
    const bus = busId ? this.inputs.network.getBus(busId) : null;
    const branch = branchId ? this.inputs.network.getBranch(branchId) : null;
    const activeBus = bus ? this.flowState?.getBusState(bus.id, 'active') : null;
    const baselineBus = bus ? this.flowState?.getBusState(bus.id, 'baseline') : null;
    const activeBranch = branch ? this.flowState?.getBranchState(branch.id, 'active') : null;
    const baselineBranch = branch ? this.flowState?.getBranchState(branch.id, 'baseline') : null;
    this.detailPanel.querySelector('.power-detail-content').innerHTML = bus
      ? detailRows([
          ['Bus', bus.id], ['Type', bus.busType],
          ['Baseline Vm', formatPowerValue(baselineBus?.vm, 'p.u.')], ['Active Vm', formatPowerValue(activeBus?.vm, 'p.u.')],
          ['Baseline angle', formatPowerValue(baselineBus?.va, 'deg')], ['Active angle', formatPowerValue(activeBus?.va, 'deg')],
          ['Voltage limits', bus.vmin + ' - ' + bus.vmax + ' p.u.']
        ])
      : branch
        ? detailRows([
            ['Branch', branch.id], ['Connection', branch.fromBusId + ' to ' + branch.toBusId],
            ['Baseline Pf', formatPowerValue(baselineBranch?.pf, 'MW')], ['Active Pf', formatPowerValue(activeBranch?.pf, 'MW')],
            ['Baseline Qf', formatPowerValue(baselineBranch?.qf, 'Mvar')], ['Active Qf', formatPowerValue(activeBranch?.qf, 'Mvar')],
            ['Baseline loading', baselineBranch?.loadingRatio == null ? 'Unbounded' : formatPowerValue(baselineBranch.loadingRatio * 100, '%', 1)],
            ['Active loading', activeBranch?.loadingRatio == null ? 'Unbounded' : formatPowerValue(activeBranch.loadingRatio * 100, '%', 1)],
            ['Active status', Number(activeBranch?.status ?? branch.status) === 1 ? 'In service' : 'Out of service']
          ])
        : '<div class="empty-state">Select a bus or branch.</div>';
  }

  updateAll() {
    this.updateViews();
    this.updateChart();
    this.updateViolations();
    this.updateSummary();
    this.updateLegend();
    this.applySelection();
  }

  cleanup() {
    this.cleanupPower();
  }
}
