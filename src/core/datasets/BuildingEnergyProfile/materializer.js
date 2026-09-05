import { FieldTemplate, RegistryTemplate, RelationTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport, normalizedBuildingId, rowsFrom } from '../shared/UrbanDatasetUtils.js';
import { BuildingEnergyProfileDataset } from './runtime.js';

export function materializeBuildingEnergyProfile({ contract, adaptorResults, roleMapping, sources }) {
  const profileSource = adaptorResults.profiles || {};
  const qualitySource = adaptorResults.quality || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const profiles = rowsFrom(profileSource).map((row) => ({
    ...row,
    buildingId: normalizedBuildingId(row)
  }));
  const quality = qualitySource.raw || qualitySource.data || {};
  const totalBuildingCount = quality.gml?.uniqueBuildingCount || profiles.length;
  const relations = profiles.map((profile) => ({
    sourceId: profile.buildingId,
    targetId: profile.buildingId,
    relationType: 'energy-profile-of-building'
  }));
  const templates = {
    registry: new RegistryTemplate({
      id: 'registry',
      label: 'Building energy profile registry',
      role: 'buildingEnergyProfileIdentity',
      data: { entities: profiles.map(({ buildingId }) => ({ buildingId })) },
      roleMapping: fieldRoleMapping(mapping, ['buildingId']),
      metadata: { keyRole: 'buildingId' }
    }),
    field: new FieldTemplate({
      id: 'field',
      label: 'Building energy characteristics',
      role: 'buildingEnergyField',
      data: { rows: profiles, support: 'urban-building', fieldType: 'mixed' },
      roleMapping: fieldRoleMapping(mapping, [
        'energySource', 'heatingMethod', 'energyEfficiencyClass', 'energyEfficiencyNumber',
        'energyCertificateClass', 'energyCertificateNumber', 'renovationDescriptor'
      ]),
      metadata: { support: 'buildingId' }
    }),
    relation: new RelationTemplate({
      id: 'relation',
      label: 'Energy profile to building relation',
      role: 'buildingEnergyRelation',
      data: { rows: relations, source: 'BuildingEnergyProfile', target: 'UrbanBuilding' },
      roleMapping: fieldRoleMapping(mapping, ['buildingId']),
      metadata: { relation: 'energy-profile-of-building' }
    })
  };
  const errors = [];
  if (!profiles.length) errors.push('Building Energy Profile is empty.');
  if (profiles.some((profile) => !profile.buildingId)) errors.push('Building Energy Profile contains an empty building ID.');
  return new BuildingEnergyProfileDataset({
    profiles,
    totalBuildingCount,
    quality,
    contract,
    templates,
    roleMapping: mapping,
    validation: makeValidationReport({
      errors,
      summary: { profileCount: profiles.length, totalBuildingCount }
    }),
    source: { profilesPath: sources.profiles?.path, qualityPath: sources.quality?.path },
    adaptorResults
  });
}
