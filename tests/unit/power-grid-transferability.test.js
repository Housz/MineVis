import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { materializePowerNetwork } from '../../src/core/datasets/PowerNetwork/materializer.js';
import { PowerNetworkContract } from '../../src/core/datasets/PowerNetwork/contract.js';
import { materializePowerOperatingState } from '../../src/core/datasets/PowerOperatingState/materializer.js';
import { PowerOperatingStateContract } from '../../src/core/datasets/PowerOperatingState/contract.js';
import { createPowerFlowStateDataset } from '../../src/core/datasets/PowerFlowState/factory.js';
import { DatasetDefinitionRegistry } from '../../src/core/datasets/definitions/index.js';
import { DatasetChannel } from '../../src/core/modules/DatasetChannel.js';

const root = 'public/data/powergrid/case30';
const manifest = JSON.parse(readFileSync(root + '/manifest.json', 'utf8'));
const networkSource = JSON.parse(readFileSync(root + '/power_network.json', 'utf8'));
const operatingSource = JSON.parse(readFileSync(root + '/power_operating_state.json', 'utf8'));
const layout = JSON.parse(readFileSync(root + '/visualization_layout.json', 'utf8'));
const quality = JSON.parse(readFileSync(root + '/quality.json', 'utf8'));
const scenarioIndex = JSON.parse(readFileSync(root + '/scenario_index.json', 'utf8'));
const load100 = JSON.parse(readFileSync(root + '/scenarios/load-100.json', 'utf8'));
const load150 = JSON.parse(readFileSync(root + '/scenarios/load-150.json', 'utf8'));

const bundle = { manifest, network: networkSource, operatingState: operatingSource, layout, quality, scenarioIndex };
const adaptorResults = { case: { raw: bundle, fields: [] } };

const network = materializePowerNetwork({
  contract: PowerNetworkContract,
  adaptorResults,
  roleMapping: {},
  sources: { case: { path: '/data/powergrid/case30/manifest.json' } }
});
const operating = materializePowerOperatingState({
  contract: PowerOperatingStateContract,
  adaptorResults,
  roleMapping: {},
  sources: { case: { path: '/data/powergrid/case30/manifest.json' } }
});

function scenario(pack, outageBranchId = '') {
  return pack.runs.find((run) => String(run.scenario.outageBranchId || '') === outageBranchId);
}

describe('Power Grid transferability prototype', () => {
  it('semanticizes one MATPOWER case into separate Graph/Registry and State Datasets', () => {
    expect(network.listBuses()).toHaveLength(30);
    expect(network.listGenerators()).toHaveLength(6);
    expect(network.listBranches()).toHaveLength(41);
    expect(network.baseMVA).toBe(100);
    expect(network.hasTemplate('Graph')).toBe(true);
    expect(network.hasTemplate('Registry')).toBe(true);
    expect(network.hasTemplate('Geometry')).toBe(false);
    expect(network.listBuses().every((bus) => !Object.hasOwn(bus, 'x') && !Object.hasOwn(bus, 'y'))).toBe(true);
    expect(operating.listBusStates()).toHaveLength(30);
    expect(operating.listGeneratorStates()).toHaveLength(6);
    expect(operating.listBranchStates()).toHaveLength(41);
    expect(operating.getTotalLoad().pd).toBeGreaterThan(0);
    expect(DatasetDefinitionRegistry.validateDataset(network).valid).toBe(true);
    expect(DatasetDefinitionRegistry.validateDataset(operating).valid).toBe(true);
  });

  it('preserves the complete MATPOWER scenario catalog and real baseline violation', () => {
    expect(scenarioIndex.scenarioCount).toBe(462);
    expect(scenarioIndex.successfulScenarioCount).toBe(440);
    expect(scenarioIndex.failedScenarioCount).toBe(22);
    expect(quality.baselineMaximumLoadingRatio).toBeCloseTo(1.0883253703, 8);
    expect(load100.runs).toHaveLength(42);
    expect(load150.runs).toHaveLength(42);
  });

  it('publishes a paired semantic Power Flow State and validates Dataset closure', () => {
    const baseline = scenario(load100);
    const active = scenario(load150, 'BR_010');
    expect(baseline.success).toBe(true);
    expect(active.success).toBe(true);
    const dataset = createPowerFlowStateDataset({
      baseline,
      active,
      network,
      revision: 1,
      provenance: { engine: 'MATPOWER 8.1', mode: 'precomputed' }
    });
    expect(dataset.getScenario('active').summary.minimumVm).toBeCloseTo(0.749695553, 6);
    expect(dataset.getBranchState('BR_010', 'active').status).toBe(0);
    expect(dataset.getViolations('baseline').loading.length).toBeGreaterThan(0);
    expect(dataset.getComparison('vm').size).toBe(30);
    const channel = new DatasetChannel({ id: 'power-flow', type: 'PowerFlowStateDataset', portId: 'powerFlowState' });
    expect(channel.publish(dataset).validation.valid).toBe(true);
    expect(channel.getDataset()).toBe(dataset);
  });

  it('does not fabricate loading for an unbounded branch', () => {
    const baseline = structuredClone(scenario(load100));
    const active = structuredClone(scenario(load100));
    baseline.branchResults[0].ratingStatus = 'unbounded';
    baseline.branchResults[0].loadingRatio = 12;
    active.branchResults[0].ratingStatus = 'unbounded';
    active.branchResults[0].loadingRatio = 12;
    const dataset = createPowerFlowStateDataset({ baseline, active, network });
    expect(dataset.getBranchState('BR_001', 'baseline').loadingRatio).toBeNull();
    expect(dataset.getBranchState('BR_001', 'active').loadingRatio).toBeNull();
    expect(DatasetDefinitionRegistry.validateDataset(dataset).valid).toBe(true);
  });
});

