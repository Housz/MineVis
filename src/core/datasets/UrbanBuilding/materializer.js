import { GeometryTemplate, RegistryTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport, normalizedBuildingId, rowsFrom } from '../shared/UrbanDatasetUtils.js';
import { UrbanBuildingDataset } from './runtime.js';

export function materializeUrbanBuilding({ contract, adaptorResults, roleMapping, sources }) {
  const registrySource = adaptorResults.registry || {};
  const geometrySource = adaptorResults.geometry || {};
  const qualitySource = adaptorResults.quality || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const buildings = rowsFrom(registrySource).map((row) => ({
    ...row,
    buildingId: normalizedBuildingId(row),
    featureIndex: Number(row.feature_index ?? row.featureIndex)
  }));
  const quality = qualitySource.raw || qualitySource.data || {};
  const geometrySupport = {
    scene: geometrySource.scene || geometrySource.raw?.scene || null,
    meshParts: geometrySource.meshParts || geometrySource.raw?.meshParts || [],
    metadata: geometrySource.metadata || geometrySource.raw?.metadata || {},
    modelPath: sources.geometry?.path || '',
    featureAttribute: '_feature_id_0'
  };
  const templates = {
    registry: new RegistryTemplate({
      id: 'registry',
      label: 'Urban building registry',
      role: 'urbanBuildingIdentity',
      data: { entities: buildings },
      roleMapping: fieldRoleMapping(mapping, [
        'buildingId', 'featureIndex', 'cityObjectUuid', 'persistentBuildingId', 'ratuId',
        'address', 'buildingUse', 'constructionYear', 'grossArea', 'volume', 'worldAnchor'
      ]),
      metadata: { keyRole: 'buildingId' }
    }),
    geometry: new GeometryTemplate({
      id: 'geometry',
      label: 'Urban building geometry',
      role: 'urbanBuildingSpatialSupport',
      data: {
        form: 'MeshSurface',
        modelPath: geometrySupport.modelPath,
        meshParts: geometrySupport.meshParts,
        scene: geometrySupport.scene,
        featureAttribute: geometrySupport.featureAttribute
      },
      roleMapping: fieldRoleMapping(mapping, ['geometrySupport', 'featureIndex']),
      metadata: {
        form: 'MeshSurface',
        crs: quality.crs || geometrySupport.metadata.crs,
        origin: quality.origin || geometrySupport.metadata.origin
      }
    })
  };
  const errors = [];
  const warnings = [];
  if (!buildings.length) errors.push('Urban Building registry is empty.');
  if (!geometrySupport.scene) errors.push('Urban Building geometry is missing.');
  const ids = new Set();
  buildings.forEach((building) => {
    if (!building.buildingId) errors.push('Urban Building contains an empty building ID.');
    if (ids.has(building.buildingId)) errors.push(`Duplicate Urban Building ID: ${building.buildingId}.`);
    ids.add(building.buildingId);
  });
  if (quality.expectedCountValidation?.valid === false) {
    warnings.push('Urban source counts differ from the validated Kalasatama baseline.');
  }
  return new UrbanBuildingDataset({
    buildings,
    geometrySupport,
    quality,
    contract,
    templates,
    roleMapping: mapping,
    validation: makeValidationReport({
      errors: [...new Set(errors)],
      warnings,
      summary: {
        buildingCount: buildings.length,
        triangleCount: quality.gml?.triangleCount || geometrySource.summary?.triangleCount || 0,
        crs: quality.crs || geometrySupport.metadata.crs
      }
    }),
    source: {
      registryPath: sources.registry?.path,
      geometryPath: sources.geometry?.path,
      qualityPath: sources.quality?.path
    },
    adaptorResults
  });
}
