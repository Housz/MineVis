import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const UrbanMobilityNetworkContract = defineSemanticContract({
  id: 'UrbanMobilityNetworkContract',
  class: 'UrbanMobilityNetwork',
  taxonomyClass: 'Urban Mobility',
  label: 'Urban Mobility Network',
  description: 'A mode-aware urban road and path network with embedded polyline geometry and source-road identity.',
  requiredTemplates: ['Graph', 'Geometry', 'Registry', 'Relation'],
  roles: [
    role('nodeId', 'Junction ID', 'Canonical network junction identity.', true, 'string', 'node_id'),
    role('edgeId', 'Segment ID', 'Canonical directed-capable network segment identity.', true, 'string', 'graph_edge_id'),
    role('sourceRoadId', 'Source Road ID', 'Original Helsinki road entity UUID.', true, 'string', 'uuid'),
    role('roadType', 'Road Type', 'Normalized road or path family.', true, 'string', 'road_type'),
    role('subtype', 'Subtype', 'Source road subtype.', false, 'string', 'subtype'),
    role('direction', 'Direction', 'Normalized one-way constraint.', false, 'string', 'direction'),
    role('gradeClass', 'Grade Class', 'Ground, bridge, underpass, or undefined grade.', false, 'string', 'grade_class'),
    role('hierarchy', 'Hierarchy', 'Road or cycling hierarchy.', false, 'string', 'hierarchy'),
    role('length', 'Length', 'Network segment length in metres.', true, 'number', 'length_m'),
    role('path', 'Polyline', 'Embedded segment polyline.', true, 'array', 'path')
  ],
  constraints: [{
    id: 'urban-mobility-incidence',
    severity: 'error',
    description: 'Every graph segment must reference existing junctions.',
    validate(dataset) {
      const ids = new Set(dataset?.listNodes?.().map((node) => node.id) || []);
      return dataset?.listEdges?.().every((edge) => ids.has(edge.source) && ids.has(edge.target))
        || { message: 'Urban mobility edges reference unknown junctions.', path: 'templates.graph' };
    }
  }]
});
