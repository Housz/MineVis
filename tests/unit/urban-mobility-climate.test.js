import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DatasetChannel } from '../../src/core/modules/DatasetChannel.js';
import { UrbanMobilityNetworkDataset } from '../../src/core/datasets/UrbanMobilityNetwork/runtime.js';
import { UrbanClimateProjectionDataset } from '../../src/core/datasets/UrbanClimateProjection/runtime.js';
import { createNetworkConditionStateDataset } from '../../src/core/datasets/NetworkConditionState/factory.js';

const mobilityManifest = JSON.parse(
  readFileSync('public/data/urban/mobility/urban_mobility_manifest.json', 'utf8')
);
const climateManifest = JSON.parse(
  readFileSync('public/data/urban/climate/urban_climate_projection_manifest.json', 'utf8')
);
const microclimateManifest = JSON.parse(
  readFileSync('public/data/urban/microclimate/urban_microclimate_manifest.json', 'utf8')
);
const climateQuality = JSON.parse(
  readFileSync('public/data/urban/climate/urban_climate_quality.json', 'utf8')
);

describe('Urban mobility and climate data baseline', () => {
  it('preserves validated road, projection, and microclimate support', () => {
    expect(mobilityManifest.counts).toMatchObject({
      sourceEntityCount: 110925,
      geometryEntityCount: 110627,
      missingGeometryCount: 298,
      nodeCount: 76835,
      edgeCount: 110884,
      pathPointCount: 470734,
      componentCount: 209,
      largestComponentNodeCount: 75611
    });
    expect(climateManifest.modelCases.map((item) => item.id)).toEqual(['H107', 'H217', 'H227', 'H327']);
    expect(climateManifest.variables).toHaveLength(7);
    expect(climateManifest.fields).toHaveLength(28);
    expect(climateManifest.grid.cells).toHaveLength(5191);
    expect(climateQuality.shpNetcdfValueAgreement).toBe(true);
    expect(microclimateManifest.timesteps).toHaveLength(23);
    expect(microclimateManifest.counts).toEqual({
      timestepCount: 23,
      surfacePointCount: 11237,
      surfaceCellCount: 22137,
      airPointCount: 30094,
      airCellCount: 144717
    });
    expect(microclimateManifest.variables.find((item) => item.id === 'windVector'))
      .toMatchObject({ support: 'air', components: 3, unit: 'm/s' });
    const utci = microclimateManifest.fields.find((item) => item.variableId === 'utciC');
    expect(utci.validCount).toBeLessThan(utci.count);
    const humidity = microclimateManifest.fields.find((item) => item.variableId === 'relativeHumidityPercent');
    expect(humidity.unit).toBe('%');
    expect(humidity.max).toBeGreaterThan(1);
  });

  it('keeps directed routing but uses weak connectivity for network components', () => {
    const dataset = new UrbanMobilityNetworkDataset({
      nodes: [
        { id: 'junction-0', x: 0, z: 0 },
        { id: 'junction-1', x: 1, z: 0 },
        { id: 'junction-2', x: 2, z: 0 }
      ],
      edges: [
        {
          id: 'road-a#0', source: 'junction-0', target: 'junction-1',
          direction: 'forward', eligibilityMask: 5, length: 1, pathStart: 0, pathCount: 2
        },
        {
          id: 'road-b#0', source: 'junction-1', target: 'junction-2',
          direction: 'reverse', eligibilityMask: 1, length: 1, pathStart: 2, pathCount: 2
        }
      ],
      bundle: {
        paths: new Float32Array([0, 0, 1, 0, 1, 0, 2, 0]),
        manifest: { bounds: { min: [0, 0, 0], max: [2, 0, 0] } }
      },
      contract: { class: 'UrbanMobilityNetwork' }
    });
    const walking = dataset.getAdjacency('walking');
    expect(walking.get('junction-0').map((item) => item.to)).toEqual(['junction-1']);
    expect(walking.get('junction-1')).toHaveLength(0);
    expect(walking.get('junction-2').map((item) => item.to)).toEqual(['junction-1']);
    expect(dataset.getConnectedComponents('walking')).toHaveLength(1);
    expect(dataset.getConnectedComponents('vehicle')).toHaveLength(2);
    expect(dataset.nearestNode({ x: 1, z: 0 }, 'vehicle')?.id).toBe('junction-1');
  });

  it('preserves missing support in climate differences', () => {
    const dataset = new UrbanClimateProjectionDataset({
      manifest: {
        modelCases: [{ id: 'A' }, { id: 'B' }],
        variables: [{ id: 'temperature', unit: 'degC' }],
        fields: [
          { modelCaseId: 'A', variableId: 'temperature', offset: 0, count: 3, unit: 'degC' },
          { modelCaseId: 'B', variableId: 'temperature', offset: 3, count: 3, unit: 'degC' }
        ],
        grid: { cells: [{ bbox: [0, 0, 1, 1] }, { bbox: [1, 0, 2, 1] }, { bbox: [2, 0, 3, 1] }] }
      },
      values: new Float32Array([10, Number.NaN, 30, 13, 20, Number.NaN]),
      contract: { class: 'UrbanClimateProjection' }
    });
    const difference = dataset.getDifference('A', 'B', 'temperature');
    expect(Array.from(difference.support)).toEqual([3, 2, 1]);
    expect(difference.values[0]).toBe(3);
    expect(Number.isNaN(difference.values[1])).toBe(true);
    expect(difference.supportDifferenceCount).toBe(2);
    expect(dataset.sampleAtPoint({ x: 1.5, z: 0.5 }, 'A', 'temperature')).toBeNull();
  });

  it('validates the derived Network Condition State closure without zero-filling', () => {
    const dataset = createNetworkConditionStateDataset([
      {
        edgeId: 'road-a#0',
        modelCaseId: 'H107',
        periodStart: 1980,
        periodEnd: 2009,
        conditionMetric: 'difficultPedestrianConditionsHours',
        difficultHours: 120,
        conditionScore: 0.4,
        conditionClass: 'moderate',
        coverageFraction: 1,
        sampleCount: 3,
        provenance: { source: 'URCLIM' }
      },
      {
        edgeId: 'road-b#0',
        modelCaseId: 'H107',
        conditionMetric: 'difficultPedestrianConditionsHours',
        difficultHours: null,
        conditionScore: null,
        conditionClass: 'missing',
        coverageFraction: 0,
        sampleCount: 0,
        provenance: { source: 'URCLIM' }
      }
    ], {
      revision: 4,
      networkEdgeIds: ['road-a#0', 'road-b#0'],
      provenance: { aggregation: 'length-weighted-mean' }
    });
    expect(dataset.validation.valid).toBe(true);
    expect(dataset.getEdgeState('road-b#0').difficultHours).toBeNull();
    expect(dataset.getCoverageSummary()).toMatchObject({
      edgeCount: 2,
      matchedEdgeCount: 1,
      unmatchedEdgeCount: 1,
      meanCoverage: 0.5
    });
    const channel = new DatasetChannel({
      id: 'urban-condition',
      type: 'NetworkConditionStateDataset',
      portId: 'conditionState'
    });
    const published = channel.publish(dataset);
    expect(published.dataset).toBe(dataset);
    expect(published.revision).toBe(1);
    expect(channel.getDataset()).toBe(dataset);
    const invalid = createNetworkConditionStateDataset([
      { edgeId: 'unknown-edge', modelCaseId: 'H107', coverageFraction: 1 }
    ], { networkEdgeIds: ['road-a#0'] });
    expect(invalid.validation.valid).toBe(false);
    expect(invalid.validation.errors[0]).toContain('unknown edge');
  });
});
