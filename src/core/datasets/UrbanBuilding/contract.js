import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const UrbanBuildingContract = defineSemanticContract({
  id: 'UrbanBuildingContract',
  class: 'UrbanBuilding',
  taxonomyClass: 'Urban Built Environment',
  label: 'Urban Building',
  description: 'Identifiable urban buildings with spatial representation and stable physical attributes.',
  requiredTemplates: ['Registry', 'Geometry'],
  roles: [
    role('buildingId', 'Building ID', 'Canonical CityGML building identity.', true, 'string', 'building_id'),
    role('featureIndex', 'Feature Index', 'Geometry feature index used for color and pick lookup.', true, 'number', 'feature_index'),
    role('geometrySupport', 'Geometry Support', 'Renderable CityGML-derived building geometry.', true, 'string', 'meshParts.name'),
    role('cityObjectUuid', 'City Object UUID', 'City object UUID without the BID prefix.', false, 'string', 'city_object_uuid'),
    role('persistentBuildingId', 'Persistent Building ID', 'VTJ-PRT external building identifier.', false, 'string', 'persistent_building_id'),
    role('ratuId', 'RATU ID', 'RATU external identifier.', false, 'string', 'ratu_id'),
    role('address', 'Address', 'Building street address.', false, 'string', 'address'),
    role('buildingUse', 'Building Use', 'Stable building-use description.', false, 'string', 'building_use'),
    role('constructionYear', 'Construction Year', 'Recorded construction year.', false, 'number', 'construction_year'),
    role('grossArea', 'Gross Area', 'Gross building area in square metres.', false, 'number', 'gross_area_m2'),
    role('volume', 'Volume', 'Building volume in cubic metres.', false, 'number', 'volume_m3'),
    role('worldAnchor', 'World Anchor', 'Local Three.js anchor of the building.', false, 'string', 'anchor_x')
  ],
  constraints: [{
    id: 'urban-building-geometry-index',
    severity: 'error',
    description: 'Each building requires a stable feature index.',
    validate(dataset) {
      return dataset?.listBuildings?.().every((building) => Number.isInteger(building.featureIndex))
        || { message: 'Urban Building feature indices must be integers.', path: 'registry.feature_index' };
    }
  }]
});
