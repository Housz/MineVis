import { createPowerFlowStateDataset } from '../../../datasets/PowerFlowState/factory.js';
import { legendList } from '../../../../ui/RuntimeLegends.js';
import { PowerOperatorBase } from '../shared/PowerOperatorBase.js';
import { PowerFlowEngineClient } from '../shared/PowerFlowEngineClient.js';
import { PowerNetworkView } from '../shared/PowerNetworkView.js';
import { detailRows, formatPowerValue, powerPanel } from '../shared/PowerViews.js';

export class PowerFlowScenarioAnalysisRuntime extends PowerOperatorBase {
  constructor(nodeModel, inputs) {
    super(nodeModel, inputs);
    this.params = { loadScale: 1, outageBranchId: null, ...(nodeModel.params || {}) };
    this.outputRevision = 0;
    this.runToken = 0;
  }

  async attach(options) {
    this.attachPower(options);
    if (!this.inputs.network || !this.inputs.operatingState) {
      throw new Error('Power Flow Scenario Analysis requires Power Network and Power Operating State inputs.');
    }
    if (this.inputs.network.caseHash !== this.inputs.operatingState.caseHash) {
      throw new Error('Power Network and Power Operating State case hashes do not match.');
    }
    this.engineClient = new PowerFlowEngineClient(this.inputs.network);
    this.createPanels();
    this.registerContributions();
    this.view = this.trackView(new PowerNetworkView(
      this.networkPanel.querySelector('.power-network-host'),
      this.inputs.network,
      {
        onSelectBus: (bus) => this.selectBus(bus),
        onSelectBranch: (branch) => this.selectBranch(branch),
        onBlank: () => this.clearSelection()
      }
    ));
    this.installControls();
    this.track(this.context.subscribe('selectedPowerBranch', (id, change) => {
      if (change?.source === this.id) return;
      this.selectedBranchId = id || null;
      this.updateCandidateStatus();
      this.applySelection();
    }, { immediate: true }));
    this.track(this.context.subscribe('selectedPowerBus', () => this.applySelection(), { immediate: true }));
    this.updateNetwork();
    await this.runScenario({ initial: true });
    return { cleanup: () => this.cleanup() };
  }

  createPanels() {
    this.networkPanel = powerPanel('Power Flow Scenario Network', 'power-scenario-network', '<div class="power-network-host"></div>');
    this.controlPanel = powerPanel('Power Flow Scenario Controls', 'power-scenario-controls',
      '<div class="control-grid power-control-grid">' +
      '<label>Load scale <span class="power-load-scale-value">1.00x</span><input class="power-load-scale" type="range" min="1" max="1.5" step="0.05"></label>' +
      '<label>Branch outage<select class="power-outage-branch"><option value="">None</option></select></label>' +
      '<button type="button" class="power-use-selected">Use selected branch</button>' +
      '<button type="button" class="power-run-scenario primary">Run Scenario</button>' +
      '<button type="button" class="power-reset-baseline">Reset Baseline</button>' +
      '<div class="power-scenario-draft"></div>' +
      '</div>');
    this.statusPanel = powerPanel('MATPOWER Solver Status', 'power-solver-status', '<div class="power-solver-status-content"></div>');
    this.summaryPanel = powerPanel('Baseline vs Active Summary', 'power-scenario-summary', '<div class="power-summary-content"></div>');
    this.diagnosticsPanel = powerPanel('Power Flow Diagnostics', 'power-scenario-diagnostics', '<div class="power-diagnostics-content"></div>');
    this.legendPanel = powerPanel('Scenario Network Legend', 'power-scenario-legend', '<div class="power-legend-content"></div>');
  }

  registerContributions() {
    [
      ['network', 'Power Flow Scenario Network', this.networkPanel, 'topology-view', 'detail', 'center', 'canvas', { width: 780, height: 480 }],
      ['controls', 'Power Flow Scenario Controls', this.controlPanel, 'control', 'control', 'right', 'form'],
      ['status', 'MATPOWER Solver Status', this.statusPanel, 'panel', 'detail', 'right', 'table'],
      ['summary', 'Baseline vs Active Summary', this.summaryPanel, 'panel', 'detail', 'bottom', 'table'],
      ['diagnostics', 'Power Flow Diagnostics', this.diagnosticsPanel, 'panel', 'detail', 'right', 'table'],
      ['legend', 'Scenario Network Legend', this.legendPanel, 'legend', 'legend', 'right', 'table']
    ].forEach(([suffix, label, element, kind, role, region, profile, size]) => this.registerPanelContribution({
      id: this.id + ':' + suffix, label, element, kind, semanticRole: role,
      objectSystem: 'powerFlowScenario', region, profile, size
    }));
  }

  installControls() {
    const branches = this.inputs.network.listBranches().filter((branch) => Number(branch.status) === 1);
    this.loadInput = this.controlPanel.querySelector('.power-load-scale');
    this.loadValue = this.controlPanel.querySelector('.power-load-scale-value');
    this.outageInput = this.controlPanel.querySelector('.power-outage-branch');
    this.runButton = this.controlPanel.querySelector('.power-run-scenario');
    this.loadInput.value = String(this.params.loadScale);
    this.outageInput.innerHTML = '<option value="">None</option>' + branches.map((branch) =>
      '<option value="' + branch.id + '">' + branch.id + ' - ' + branch.fromBusId + ' to ' + branch.toBusId + '</option>'
    ).join('');
    this.outageInput.value = this.params.outageBranchId || '';
    this.loadInput.addEventListener('input', () => {
      this.params.loadScale = Number(this.loadInput.value);
      this.loadValue.textContent = this.params.loadScale.toFixed(2) + 'x';
      this.updateCandidateStatus();
    });
    this.outageInput.addEventListener('change', () => {
      this.params.outageBranchId = this.outageInput.value || null;
      this.updateCandidateStatus();
      this.updateNetwork();
    });
    this.controlPanel.querySelector('.power-use-selected').addEventListener('click', () => {
      if (!this.selectedBranchId) return;
      const branch = this.inputs.network.getBranch(this.selectedBranchId);
      if (!branch || Number(branch.status) !== 1) return;
      this.params.outageBranchId = branch.id;
      this.outageInput.value = branch.id;
      this.updateCandidateStatus();
      this.updateNetwork();
    });
    this.runButton.addEventListener('click', () => this.runScenario());
    this.controlPanel.querySelector('.power-reset-baseline').addEventListener('click', () => {
      this.params.loadScale = 1;
      this.params.outageBranchId = null;
      this.loadInput.value = '1';
      this.outageInput.value = '';
      this.loadValue.textContent = '1.00x';
      this.updateCandidateStatus();
      this.updateNetwork();
      this.runScenario();
    });
    this.updateCandidateStatus();
  }

  updateCandidateStatus() {
    const draft = this.controlPanel.querySelector('.power-scenario-draft');
    draft.innerHTML = detailRows([
      ['Draft load', Number(this.params.loadScale).toFixed(2) + 'x'],
      ['Draft outage', this.params.outageBranchId || 'None'],
      ['Selected branch', this.selectedBranchId || 'None'],
      ['Execution', 'Click Run Scenario to apply']
    ]);
  }

  async runScenario({ initial = false } = {}) {
    const token = ++this.runToken;
    this.runButton.disabled = true;
    this.statusPanel.querySelector('.power-solver-status-content').innerHTML = detailRows([
      ['Status', 'Running MATPOWER AC power flow...'],
      ['Load scale', Number(this.params.loadScale).toFixed(2) + 'x'],
      ['Outage', this.params.outageBranchId || 'None']
    ]);
    try {
      const pair = await this.engineClient.runPair({
        loadScale: this.params.loadScale,
        outageBranchId: this.params.outageBranchId
      });
      if (token !== this.runToken) return;
      if (!pair.active?.success) {
        const diagnostics = Array.isArray(pair.active?.diagnostics) ? pair.active.diagnostics : [pair.active?.diagnostics || 'MATPOWER did not converge.'];
        throw new Error(diagnostics.join(' '));
      }
      const dataset = createPowerFlowStateDataset({
        baseline: pair.baseline,
        active: pair.active,
        network: this.inputs.network,
        revision: ++this.outputRevision,
        provenance: {
          operatorId: this.id,
          caseId: this.inputs.network.caseId,
          caseHash: this.inputs.network.caseHash,
          executionMode: pair.active.engine?.executionMode
        }
      });
      this.flowState = dataset;
      this.publishOutput('powerFlowState', dataset);
      this.context.set('activePowerScenario', {
        scenarioId: dataset.active.scenario.scenarioId,
        loadScale: dataset.active.scenario.loadScale,
        outageBranchId: dataset.active.scenario.outageBranchId || null,
        executionMode: dataset.active.engine.executionMode,
        revision: dataset.revision
      }, { source: this.id });
      this.updateResultViews();
      if (!initial) this.applySelection();
    } catch (error) {
      if (token !== this.runToken) return;
      this.statusPanel.querySelector('.power-solver-status-content').innerHTML = detailRows([
        ['Status', 'Simulation failed'],
        ['Last successful revision', this.flowState?.revision || 'None']
      ]);
      this.diagnosticsPanel.querySelector('.power-diagnostics-content').innerHTML =
        '<div class="runtime-diagnostic error">' + String(error.message || error) + '</div>' +
        '<div class="runtime-note">The last successful Power Flow State remains active; no synthetic result was published.</div>';
    } finally {
      if (token === this.runToken) this.runButton.disabled = false;
    }
  }

  updateResultViews() {
    const active = this.flowState.active;
    const baseline = this.flowState.baseline;
    const engineMode = active.engine.executionMode === 'live' ? 'Live MATPOWER' : 'Precomputed MATPOWER Result';
    this.statusPanel.querySelector('.power-solver-status-content').innerHTML = detailRows([
      ['Status', active.success ? 'Converged' : 'Failed'],
      ['Engine', engineMode], ['MATPOWER', active.engine.version], ['Solver', active.engine.solver],
      ['Elapsed', formatPowerValue(active.elapsedMs, 'ms', 1)], ['Dataset revision', this.flowState.revision]
    ]);
    this.summaryPanel.querySelector('.power-summary-content').innerHTML = detailRows([
      ['Baseline max loading', formatPowerValue((baseline.summary.maximumLoadingRatio || 0) * 100, '%', 2)],
      ['Active max loading', formatPowerValue((active.summary.maximumLoadingRatio || 0) * 100, '%', 2)],
      ['Baseline minimum Vm', formatPowerValue(baseline.summary.minimumVm, 'p.u.')],
      ['Active minimum Vm', formatPowerValue(active.summary.minimumVm, 'p.u.')],
      ['Active overloaded branches', active.summary.overloadedBranchCount],
      ['Active power loss', formatPowerValue(active.summary.activePowerLoss, 'MW')]
    ]);
    this.diagnosticsPanel.querySelector('.power-diagnostics-content').innerHTML =
      '<div class="runtime-diagnostic ready">MATPOWER returned a converged AC power-flow solution.</div>' +
      '<div class="runtime-note">Scenario results are published as PowerFlowStateDataset revision ' + this.flowState.revision + '.</div>';
    this.updateNetwork();
  }

  updateNetwork() {
    const outage = this.params.outageBranchId;
    this.view?.setEncoding({
      showLabels: true,
      busStyle: (bus) => ({ fill: bus.busType === 'REF' ? '#f97316' : bus.busType === 'PV' ? '#22c55e' : '#38bdf8', stroke: '#e2e8f0' }),
      branchStyle: (branch) => ({
        stroke: branch.id === outage ? '#ef4444' : '#64748b',
        width: branch.id === outage ? 4 : 2,
        opacity: 0.9,
        dashed: branch.id === outage || Number(branch.status) !== 1
      })
    });
    this.legendPanel.querySelector('.power-legend-content').innerHTML = legendList([
      { label: 'In-service branch', color: '#64748b', marker: 'line' },
      { label: 'Draft outage candidate', color: '#ef4444', marker: 'line' },
      { label: 'Reference bus', color: '#f97316', marker: 'dot' },
      { label: 'Generator bus', color: '#22c55e', marker: 'dot' }
    ]);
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
    this.selectedBranchId = branch.id;
    this.context.batch(() => {
      this.context.set('selectedPowerBus', null, { source: this.id });
      this.publishSelection('selectedPowerBranch', 'powerBranch', branch.id);
    }, { source: this.id });
    this.updateCandidateStatus();
    this.applySelection();
    return true;
  }

  applySelection() {
    const busId = this.context.get('selectedPowerBus');
    const branchId = this.context.get('selectedPowerBranch');
    const neighbors = busId ? this.inputs.network.getNeighbors(busId, { activeOnly: true }).map((row) => row.busId) : [];
    this.view?.setSelection({ busId, branchId, neighborBusIds: neighbors });
  }

  cleanup() {
    this.runToken += 1;
    this.cleanupPower();
  }
}
