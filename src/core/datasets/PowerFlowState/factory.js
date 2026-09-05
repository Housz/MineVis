import { StateTemplate } from '../../semantics/DataTemplates.js';
import { PowerFlowStateContract } from './contract.js';
import { PowerFlowStateDataset } from './runtime.js';

function nullableNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeEnvelope(envelope, network) {
  if (!envelope?.success) throw new Error((envelope?.diagnostics || ['MATPOWER did not converge.']).join(' '));
  const buses = new Map(network.listBuses().map((bus) => [bus.id, bus]));
  return Object.freeze({
    ...envelope,
    diagnostics: Object.freeze([...(envelope.diagnostics || [])]),
    scenario: Object.freeze({ ...(envelope.scenario || {}) }),
    engine: Object.freeze({ ...(envelope.engine || {}) }),
    summary: Object.freeze({ ...(envelope.summary || {}) }),
    busResults: Object.freeze((envelope.busResults || []).map((row) => {
      const bus = buses.get(row.busId);
      const vm = nullableNumber(row.vm);
      return Object.freeze({
        ...row,
        vm,
        va: nullableNumber(row.va),
        violation: vm != null && bus ? vm < Number(bus.vmin) || vm > Number(bus.vmax) : false
      });
    })),
    generatorResults: Object.freeze((envelope.generatorResults || []).map((row) => Object.freeze({
      ...row,
      pg: nullableNumber(row.pg),
      qg: nullableNumber(row.qg)
    }))),
    branchResults: Object.freeze((envelope.branchResults || []).map((row) => Object.freeze({
      ...row,
      pf: nullableNumber(row.pf),
      qf: nullableNumber(row.qf),
      pt: nullableNumber(row.pt),
      qt: nullableNumber(row.qt),
      loadingRatio: row.ratingStatus === 'unbounded' ? null : nullableNumber(row.loadingRatio)
    })))
  });
}

function stateRows(key, envelope) {
  return [
    ...envelope.busResults.map((row) => ({ scenarioKey: key, subjectType: 'bus', subjectId: row.busId, success: true, ...row })),
    ...envelope.generatorResults.map((row) => ({ scenarioKey: key, subjectType: 'generator', subjectId: row.generatorId, success: true, ...row })),
    ...envelope.branchResults.map((row) => ({ scenarioKey: key, subjectType: 'branch', subjectId: row.branchId, success: true, ...row }))
  ];
}

export function createPowerFlowStateDataset({ baseline, active, network, revision = 0, provenance = {} }) {
  if (!network || network.semanticClass !== 'PowerNetwork') throw new Error('Power Flow State requires PowerNetworkDataset.');
  const normalizedBaseline = normalizeEnvelope(baseline, network);
  const normalizedActive = normalizeEnvelope(active, network);
  if (normalizedBaseline.scenario?.caseHash !== network.caseHash || normalizedActive.scenario?.caseHash !== network.caseHash) {
    throw new Error('Power flow case hash does not match the Power Network Dataset.');
  }
  const rows = [...stateRows('baseline', normalizedBaseline), ...stateRows('active', normalizedActive)];
  const templates = {
    state: new StateTemplate({
      id: 'state',
      label: 'MATPOWER power-flow states',
      role: 'powerFlowState',
      data: { rows },
      roleMapping: {
        scenarioKey: 'scenarioKey',
        subjectId: 'subjectId',
        subjectType: 'subjectType',
        vm: 'vm',
        va: 'va',
        pf: 'pf',
        qf: 'qf',
        loadingRatio: 'loadingRatio',
        success: 'success'
      },
      metadata: { subjectRole: 'subjectId', timeRole: 'scenarioKey', valueRole: 'powerFlowResults' }
    })
  };
  return new PowerFlowStateDataset({
    baseline: normalizedBaseline,
    active: normalizedActive,
    revision,
    provenance,
    contract: PowerFlowStateContract,
    templates,
    roleMapping: {
      scenarioKey: 'scenarioKey',
      subjectId: 'subjectId',
      subjectType: 'subjectType',
      vm: 'vm',
      va: 'va',
      pf: 'pf',
      qf: 'qf',
      loadingRatio: 'loadingRatio',
      success: 'success'
    },
    validation: {
      valid: true,
      errors: [],
      warnings: [],
      diagnostics: [],
      summary: {
        revision,
        baselineScenarioId: normalizedBaseline.scenario.scenarioId,
        activeScenarioId: normalizedActive.scenario.scenarioId,
        executionMode: normalizedActive.engine.executionMode
      }
    }
  });
}
