import { legendList } from '../../../../ui/RuntimeLegends.js';
import { PowerOperatorBase } from '../shared/PowerOperatorBase.js';
import { PowerNetworkView } from '../shared/PowerNetworkView.js';
import { detailRows, formatPowerValue, powerPanel } from '../shared/PowerViews.js';

const BUS_COLORS = { REF: '#f97316', PV: '#22c55e', PQ: '#38bdf8', NONE: '#64748b' };
const CATEGORY_COLORS = ['#38bdf8', '#f59e0b', '#34d399', '#a78bfa', '#fb7185', '#22d3ee'];

function categoryColor(value) {
  return CATEGORY_COLORS[Math.abs(Number(value) || 0) % CATEGORY_COLORS.length];
}

export class PowerNetworkOverviewRuntime extends PowerOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = {
      colorBy: 'busType',
      showLabels: true,
      activeBranchesOnly: true,
      componentRank: 0,
      ...(nodeModel.params || {})
    };
  }

  async attach(options) {
    this.attachPower(options);
    const network = this.inputs.network;
    if (!network || network.semanticClass !== 'PowerNetwork') throw new Error('Power Network Overview requires PowerNetworkDataset.');
    this.createPanels();
    this.registerContributions();
    this.view = this.trackView(new PowerNetworkView(
      this.topologyPanel.querySelector('.power-network-host'),
      network,
      {
        onSelectBus: (bus) => this.selectBus(bus),
        onSelectBranch: (branch) => this.selectBranch(branch),
        onBlank: () => this.clearSelection()
      }
    ));
    this.installControls();
    this.track(this.context.subscribe('selectedPowerBus', (id, change) => {
      if (change?.source !== this.id) this.applySelection({ busId: id });
    }, { immediate: true }));
    this.track(this.context.subscribe('selectedPowerBranch', (id, change) => {
      if (change?.source !== this.id) this.applySelection({ branchId: id });
    }, { immediate: true }));
    this.updateAll();
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.topologyPanel = powerPanel('Power Network Topology', 'power-network-topology', '<div class="power-network-host"></div>');
    this.controlPanel = powerPanel('Power Network Overview Controls', 'power-network-controls',
      '<div class="control-grid power-control-grid">' +
      '<label>Color by<select class="power-color-by"><option value="busType">Bus type</option><option value="area">Area</option><option value="zone">Zone</option></select></label>' +
      '<label class="runtime-checkbox"><input class="power-show-labels" type="checkbox"> Show bus labels</label>' +
      '<label class="runtime-checkbox"><input class="power-active-only" type="checkbox"> Active branches only</label>' +
      '<label>Connected component<select class="power-component"><option value="0">All components</option></select></label>' +
      '<button type="button" class="power-reset-layout">Reset visualization layout</button>' +
      '</div>');
    this.detailPanel = powerPanel('Power Entity Detail', 'power-network-detail', '<div class="power-detail-content"></div>');
    this.summaryPanel = powerPanel('Power Network Summary', 'power-network-summary', '<div class="power-summary-content"></div>');
    this.legendPanel = powerPanel('Power Network Legend', 'power-network-legend', '<div class="power-legend-content"></div>');
  }

  registerContributions() {
    [
      ['topology', 'Power Network Topology', this.topologyPanel, 'topology-view', 'detail', 'center', 'canvas', { width: 780, height: 480 }],
      ['controls', 'Power Network Overview Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      ['detail', 'Power Entity Detail', this.detailPanel, 'panel', 'detail', 'right', 'table'],
      ['summary', 'Power Network Summary', this.summaryPanel, 'panel', 'detail', 'right', 'table'],
      ['legend', 'Power Network Legend', this.legendPanel, 'legend', 'legend', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile, size]) => this.registerPanelContribution({
      id: this.id + ':' + suffix,
      label,
      element,
      kind,
      semanticRole: role,
      objectSystem: 'powerNetwork',
      region,
      profile,
      size
    }));
  }

  installControls() {
    const color = this.controlPanel.querySelector('.power-color-by');
    const labels = this.controlPanel.querySelector('.power-show-labels');
    const active = this.controlPanel.querySelector('.power-active-only');
    const component = this.controlPanel.querySelector('.power-component');
    color.value = this.params.colorBy;
    labels.checked = Boolean(this.params.showLabels);
    active.checked = Boolean(this.params.activeBranchesOnly);
    const components = this.inputs.network.getConnectedComponents({ activeOnly: false });
    component.innerHTML = '<option value="0">All components</option>' + components.map((item, index) => '<option value="' + (index + 1) + '">Component ' + (index + 1) + ' - ' + item.busCount + ' buses</option>').join('');
    component.value = String(this.params.componentRank || 0);
    color.addEventListener('change', () => { this.params.colorBy = color.value; this.updateEncoding(); });
    labels.addEventListener('change', () => { this.params.showLabels = labels.checked; this.updateEncoding(); });
    active.addEventListener('change', () => { this.params.activeBranchesOnly = active.checked; this.updateEncoding(); });
    component.addEventListener('change', () => { this.params.componentRank = Number(component.value); this.updateEncoding(); });
    this.controlPanel.querySelector('.power-reset-layout').addEventListener('click', () => this.view.fit());
  }

  componentBusIds() {
    if (!this.params.componentRank) return null;
    return new Set(this.inputs.network.getConnectedComponents({ activeOnly: this.params.activeBranchesOnly })[this.params.componentRank - 1]?.busIds || []);
  }

  updateEncoding() {
    const allowed = this.componentBusIds();
    this.view.setEncoding({
      showLabels: this.params.showLabels,
      busStyle: (bus) => ({
        fill: this.params.colorBy === 'busType' ? BUS_COLORS[bus.busType] : categoryColor(bus[this.params.colorBy]),
        stroke: '#e2e8f0',
        opacity: !allowed || allowed.has(bus.id) ? 1 : 0.12
      }),
      branchStyle: (branch) => {
        const visible = (!this.params.activeBranchesOnly || Number(branch.status) === 1)
          && (!allowed || allowed.has(branch.fromBusId) && allowed.has(branch.toBusId));
        return {
          stroke: Number(branch.status) === 1 ? '#64748b' : '#475569',
          width: branch.effectiveTapRatio !== 1 ? 3 : 2,
          opacity: visible ? 0.88 : 0.06,
          dashed: Number(branch.status) !== 1
        };
      }
    });
    this.updateLegend();
  }

  updateLegend() {
    const items = this.params.colorBy === 'busType'
      ? [
          { label: 'Reference bus', color: BUS_COLORS.REF, marker: 'dot' },
          { label: 'PV bus', color: BUS_COLORS.PV, marker: 'dot' },
          { label: 'PQ bus', color: BUS_COLORS.PQ, marker: 'dot' }
        ]
      : [...new Set(this.inputs.network.listBuses().map((bus) => bus[this.params.colorBy]))].map((value) => ({
          label: (this.params.colorBy === 'area' ? 'Area ' : 'Zone ') + value,
          color: categoryColor(value),
          marker: 'dot'
        }));
    items.push(
      { label: 'Generator connected', color: '#fbbf24', marker: 'dot' },
      { label: 'Transformer / non-unit tap', color: '#a78bfa', marker: 'line' },
      { label: 'Out of service', color: '#475569', marker: 'line' }
    );
    this.legendPanel.querySelector('.power-legend-content').innerHTML = legendList(items);
  }

  selectBus(bus) {
    if (!bus) return false;
    this.context.batch(() => {
      this.context.set('selectedPowerBranch', null, { source: this.id });
      this.publishSelection('selectedPowerBus', 'powerBus', bus.id);
    }, { source: this.id });
    this.applySelection({ busId: bus.id });
    return true;
  }

  selectBranch(branch) {
    if (!branch) return false;
    this.context.batch(() => {
      this.context.set('selectedPowerBus', null, { source: this.id });
      this.publishSelection('selectedPowerBranch', 'powerBranch', branch.id);
    }, { source: this.id });
    this.applySelection({ branchId: branch.id });
    return true;
  }

  applySelection({ busId = this.context.get('selectedPowerBus'), branchId = this.context.get('selectedPowerBranch') } = {}) {
    const bus = busId ? this.inputs.network.getBus(busId) : null;
    const branch = branchId ? this.inputs.network.getBranch(branchId) : null;
    const neighbors = bus ? this.inputs.network.getNeighbors(bus.id, { activeOnly: true }).map((item) => item.busId) : [];
    this.view?.setSelection({ busId: bus?.id, branchId: branch?.id, neighborBusIds: neighbors });
    const operating = this.inputs.operatingState;
    this.detailPanel.querySelector('.power-detail-content').innerHTML = bus
      ? detailRows([
          ['Bus', bus.id], ['Type', bus.busType], ['Base voltage', formatPowerValue(bus.baseKV, 'kV', 1)],
          ['Area', bus.area], ['Zone', bus.zone], ['Voltage limits', bus.vmin + ' - ' + bus.vmax + ' p.u.'],
          ['Active demand', formatPowerValue(operating?.getBusState?.(bus.id)?.pd, 'MW')],
          ['Reactive demand', formatPowerValue(operating?.getBusState?.(bus.id)?.qd, 'Mvar')],
          ['Active neighbors', neighbors.length]
        ])
      : branch
        ? detailRows([
            ['Branch', branch.id], ['Connection', branch.fromBusId + ' to ' + branch.toBusId],
            ['Status', Number(branch.status) === 1 ? 'In service' : 'Out of service'],
            ['R / X', branch.r + ' / ' + branch.x + ' p.u.'],
            ['Rate A', Number(branch.rateA) > 0 ? formatPowerValue(branch.rateA, 'MVA', 1) : 'Unbounded'],
            ['Tap ratio', branch.effectiveTapRatio], ['Phase shift', formatPowerValue(branch.phaseShift, 'deg', 1)]
          ])
        : '<div class="empty-state">Select a bus or branch.</div>';
  }

  updateSummary() {
    const network = this.inputs.network;
    const operating = this.inputs.operatingState;
    const load = operating?.getTotalLoad?.() || {};
    const components = network.getConnectedComponents({ activeOnly: true });
    this.summaryPanel.querySelector('.power-summary-content').innerHTML = detailRows([
      ['Source case', network.caseId], ['MATPOWER', network.manifest?.matpowerVersion],
      ['Base MVA', network.baseMVA], ['Buses', network.listBuses().length],
      ['Branches', network.listBranches().length],
      ['In-service branches', network.listBranches().filter((row) => Number(row.status) === 1).length],
      ['Generators', network.listGenerators().length], ['Connected components', components.length],
      ['Total active demand', formatPowerValue(load.pd, 'MW')], ['Total reactive demand', formatPowerValue(load.qd, 'Mvar')]
    ]);
  }

  updateAll() {
    this.updateEncoding();
    this.updateSummary();
    this.applySelection();
  }

  cleanup() {
    this.cleanupPower();
  }
}
