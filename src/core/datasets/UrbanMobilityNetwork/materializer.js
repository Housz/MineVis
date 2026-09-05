import { GeometryTemplate, GraphTemplate, RegistryTemplate, RelationTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport, rowsFrom } from '../shared/UrbanDatasetUtils.js';
import { UrbanMobilityNetworkDataset } from './runtime.js';

const DIRECTIONS = ['both', 'forward', 'reverse', 'unknown'];

export function materializeUrbanMobilityNetwork({ contract, adaptorResults, roleMapping, sources }) {
  const network = adaptorResults.network?.raw || {};
  const registry = rowsFrom(adaptorResults.registry || {});
  const quality = adaptorResults.quality?.raw || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const manifest = network.manifest || {};
  const stride = manifest.layout?.edgeStride || 8;
  const nodeCount = manifest.counts?.nodeCount || Math.floor((network.nodes?.length || 0) / 2);
  const edgeCount = manifest.counts?.edgeCount || Math.floor((network.edges?.length || 0) / stride);
  const nodes = Array.from({ length: nodeCount }, (_, index) => ({
    id: `junction-${index}`,
    index,
    x: network.nodes[index * 2],
    y: 0,
    z: network.nodes[index * 2 + 1]
  }));
  const edges = Array.from({ length: edgeCount }, (_, index) => {
    const offset = index * stride;
    const registryIndex = network.edges[offset + 4];
    const flags = network.edges[offset + 5];
    const entity = registry[registryIndex] || {};
    return {
      id: String(entity.graph_edge_id || entity.edgeId || `edge-${index}`),
      index,
      source: `junction-${network.edges[offset]}`,
      target: `junction-${network.edges[offset + 1]}`,
      pathStart: network.edges[offset + 2],
      pathCount: network.edges[offset + 3],
      registryIndex,
      direction: DIRECTIONS[flags & 3] || 'unknown',
      eligibilityMask: (flags >> 2) & 7,
      gradeCode: (flags >> 5) & 3,
      associationStart: network.edges[offset + 6] || 0,
      associationCount: network.edges[offset + 7] || 0,
      sourceRoadId: String(entity.uuid || entity.source_road_id || ''),
      roadType: entity.road_type || entity.paatyyppi || 'Unknown',
      subtype: entity.subtype || entity.alatyyppi || '',
      hierarchy: entity.hierarchy || entity.hierarkia || '',
      gradeClass: entity.grade_class || entity.silta_alikulku || 'undefined',
      length: Number(entity.length_m ?? entity.pituus ?? 0),
      label: entity.name || entity.nimi || entity.subtype || entity.alatyyppi || entity.graph_edge_id
    };
  });
  const relations = edges.map((edge) => ({
    sourceId: edge.id,
    targetId: edge.sourceRoadId,
    relationType: 'derived-from-source-road'
  }));
  const templates = {
    graph: new GraphTemplate({
      id: 'graph', label: 'Urban mobility graph', role: 'urbanMobilityTopology',
      data: { form: 'DirectedGraph', nodes, edges },
      roleMapping: fieldRoleMapping(mapping, ['nodeId', 'edgeId', 'direction', 'length'])
    }),
    geometry: new GeometryTemplate({
      id: 'geometry', label: 'Urban mobility geometry', role: 'urbanMobilitySpatialSupport',
      data: { form: 'Polyline', modelPath: sources.network?.path, points: [], bundle: network },
      roleMapping: fieldRoleMapping(mapping, ['edgeId', 'path']),
      metadata: { form: 'Polyline', crs: manifest.crs || 'EPSG:3879', origin: manifest.origin }
    }),
    registry: new RegistryTemplate({
      id: 'registry', label: 'Urban road registry', role: 'urbanMobilityIdentity',
      data: { entities: registry },
      roleMapping: fieldRoleMapping(mapping, ['sourceRoadId', 'roadType', 'subtype', 'gradeClass', 'hierarchy']),
      metadata: { keyRole: 'graph_edge_id' }
    }),
    relation: new RelationTemplate({
      id: 'relation', label: 'Graph segment to source road relation', role: 'urbanMobilitySourceRelation',
      data: { rows: relations, source: 'UrbanMobilityNetwork.edgeId', target: 'HelsinkiRoad.uuid' },
      roleMapping: fieldRoleMapping(mapping, ['edgeId', 'sourceRoadId']),
      metadata: { relation: 'derived-from-source-road' }
    })
  };
  const errors = [];
  const warnings = [];
  if (!nodes.length || !edges.length) errors.push('Urban Mobility Network graph is empty.');
  if (edges.some((edge) => !edge.sourceRoadId)) warnings.push('Some graph segments do not have a source road UUID.');
  if (manifest.counts?.missingGeometryCount) {
    warnings.push(`${manifest.counts.missingGeometryCount} source road entities have no geometry and remain registry-only.`);
  }
  return new UrbanMobilityNetworkDataset({
    nodes, edges, registry, bundle: network, quality, contract, templates,
    roleMapping: mapping,
    validation: makeValidationReport({
      errors, warnings,
      summary: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        sourceEntityCount: registry.length,
        componentCount: manifest.counts?.componentCount,
        crs: manifest.crs
      }
    }),
    source: {
      networkPath: sources.network?.path,
      registryPath: sources.registry?.path,
      qualityPath: sources.quality?.path
    },
    adaptorResults
  });
}
