import { describe, expect, it } from 'vitest';
import { DataNodeDefinitions } from '../../src/core/nodes/DataNodes.js';
import { OperatorNodeDefinitions } from '../../src/core/operators/OperatorNodes.js';
import { ModuleNodeDefinitions } from '../../src/core/modules/ModuleNodes.js';
import { NodeDefinitionRegistry } from '../../src/core/graph/NodeDefinitionRegistry.js';
import { GraphModel } from '../../src/core/graph/GraphModel.js';
import { NodeDiscoveryIndex } from '../../src/core/discovery/NodeDiscoveryIndex.js';
import {
  TaskFamilyTaxonomy,
  normalizeNodeDiscovery
} from '../../src/core/discovery/TaskFamilyTaxonomy.js';

const definitions = [
  ...DataNodeDefinitions,
  ...OperatorNodeDefinitions,
  ...ModuleNodeDefinitions
];
const index = new NodeDiscoveryIndex(definitions);

describe('MineVis task-family taxonomy', () => {
  it('defines the mining task families and the Urban transferability family with unique codes', () => {
    expect(TaskFamilyTaxonomy.map((family) => family.code)).toEqual([
      'ENV', 'VENT', 'HAZ', 'GEO', 'INFRA', 'PROD', 'MOB', 'ROBOT', 'UBE', 'UMOB', 'UCLIM', 'PGRID'
    ]);
    expect(new Set(TaskFamilyTaxonomy.map((family) => family.code)).size).toBe(12);
  });

  it('normalizes legacy auxiliaryTags as searchable keywords', () => {
    expect(normalizeNodeDiscovery({
      kind: 'operator',
      taxonomy: {
        primaryClass: 'Spatial',
        taskFamilies: ['GEO'],
        auxiliaryTags: ['Fault Proximity', '3D_scene']
      }
    })).toEqual({
      taskFamilies: ['GEO'],
      keywords: ['fault-proximity', '3d-scene']
    });
  });
});

describe('NodeDiscoveryIndex', () => {
  it('indexes every built-in Data Node and Operator with canonical metadata', () => {
    expect(DataNodeDefinitions).toHaveLength(30);
    expect(OperatorNodeDefinitions).toHaveLength(29);
    [...DataNodeDefinitions, ...OperatorNodeDefinitions].forEach((definition) => {
      const discovery = normalizeNodeDiscovery(definition);
      expect(discovery.taskFamilies.length, definition.typeId).toBeGreaterThan(0);
      expect(discovery.keywords.length, definition.typeId).toBeGreaterThan(0);
      discovery.keywords.forEach((keyword) => {
        expect(keyword, `${definition.typeId}:${keyword}`).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      });
    });
  });

  it('searches labels, task families, and hidden keywords using AND semantics', () => {
    expect(index.search({ query: 'geo section', kinds: ['operator'] })[0].definition.typeId)
      .toBe('GeologicalSectionAnalysisOperator');
    const methane = index.search({ query: 'methane', kinds: ['data'] });
    expect(methane.map((result) => result.definition.typeId)).toContain('CH4SensorReadingsDataNode');
    expect(methane.find((result) => result.definition.typeId === 'CH4SensorReadingsDataNode')?.matchedKeyword)
      .toBe('methane');
    const faultResults = index.search({ query: 'fault' });
    expect(faultResults.map((result) => result.definition.typeId)).toContain('GeologicalStructureDataNode');
    expect(index.search({ query: 'vent branch', kinds: ['data'] }).map((result) => result.definition.typeId))
      .toContain('VentilationNetworkDataNode');
  });

  it('ranks exact labels above family and keyword matches', () => {
    const results = index.search({ query: 'roadway' });
    expect(results[0].definition.typeId).toBe('RoadwayDataNode');
  });

  it('filters by node kind and reports zero-count future task families', () => {
    const geoOperators = index.search({ kinds: ['operator'], taskFamily: 'GEO' });
    expect(geoOperators).toHaveLength(5);
    expect(geoOperators.every((result) => result.definition.kind === 'operator')).toBe(true);
    const counts = index.facetCounts({ kinds: ['data', 'operator'] });
    expect(counts.GEO).toBe(15);
    expect(counts.PROD).toBe(0);
    expect(counts.ROBOT).toBe(0);
  });

  it('keeps discovery metadata out of Graph JSON', () => {
    const registry = new NodeDefinitionRegistry();
    definitions.forEach((definition) => registry.register(definition));
    const graph = new GraphModel(registry);
    graph.createNode('RoadwayDataNode', { x: 10, y: 20 });
    const document = JSON.parse(graph.serialize());
    expect(document.nodes[0]).not.toHaveProperty('discovery');
    expect(document.nodes[0]).not.toHaveProperty('taskFamilies');
    expect(document.nodes[0]).not.toHaveProperty('keywords');
  });
});
