import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const BuildingEnergyProfileContract = defineSemanticContract({
  id: 'BuildingEnergyProfileContract',
  class: 'BuildingEnergyProfile',
  taxonomyClass: 'Urban Energy',
  label: 'Building Energy Profile',
  description: 'Stable building-energy characteristics, certificates, and refurbishment descriptors.',
  requiredTemplates: ['Registry', 'Field', 'Relation'],
  roles: [
    role('buildingId', 'Building ID', 'Related canonical urban building identity.', true, 'string', 'building_id'),
    role('energySource', 'Energy Source', 'Recorded energy source.', false, 'string', 'energy_source'),
    role('heatingMethod', 'Heating Method', 'Recorded heating method.', false, 'string', 'heating_method'),
    role('energyEfficiencyClass', 'Energy Efficiency Class', 'Recorded efficiency class.', false, 'string', 'energy_efficiency_class'),
    role('energyEfficiencyNumber', 'Energy Efficiency Number', 'Recorded efficiency indicator.', false, 'number', 'energy_efficiency_number'),
    role('energyCertificateClass', 'Certificate Class', 'Energy certificate class.', false, 'string', 'energy_certificate_class'),
    role('energyCertificateNumber', 'Certificate Number', 'Energy certificate numeric indicator.', false, 'number', 'energy_certificate_number'),
    role('renovationDescriptor', 'Renovation Descriptor', 'Refurbishment or upgrade descriptor.', false, 'string', 'renovation_keywords')
  ],
  constraints: [{
    id: 'building-energy-profile-identity',
    severity: 'error',
    description: 'Every energy profile must reference a building.',
    validate(dataset) {
      return dataset?.profiles?.every((profile) => profile.buildingId)
        || { message: 'Every energy profile must reference a building.', path: 'relation.building_id' };
    }
  }]
});
