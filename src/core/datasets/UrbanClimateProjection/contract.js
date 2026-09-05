import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const UrbanClimateProjectionContract = defineSemanticContract({
  id: 'UrbanClimateProjectionContract',
  class: 'UrbanClimateProjection',
  taxonomyClass: 'Urban Climate',
  label: 'Urban Climate Projection',
  description: 'Model-generated urban climate and winter-condition fields indexed by climate period and urban-form case.',
  requiredTemplates: ['Geometry', 'Field', 'State'],
  roles: [
    role('cellId', 'Climate Cell ID', 'Stable model-grid cell identity.', true, 'string', 'cell_id'),
    role('modelCaseId', 'Model Case', 'URCLIM model case identity.', true, 'string', 'model_case_id'),
    role('periodStart', 'Period Start', 'Beginning of the climatological model period.', true, 'number', 'period_start'),
    role('periodEnd', 'Period End', 'End of the climatological model period.', true, 'number', 'period_end'),
    role('urbanForm', 'Urban Form', 'Urban-form assumption used by the model case.', false, 'string', 'urban_form'),
    role('variableId', 'Variable', 'Canonical climate variable identity.', true, 'string', 'variable_id'),
    role('value', 'Field Value', 'Model field value on the grid support.', true, 'number', 'value'),
    role('unit', 'Unit', 'Canonical unit after normalization.', true, 'string', 'unit')
  ],
  constraints: [{
    id: 'urban-climate-field-support',
    severity: 'error',
    description: 'Every declared field slice must match the model grid cell count.',
    validate(dataset) {
      const count = dataset?.getGeometrySupport?.()?.cellCount || 0;
      return dataset?.fieldDescriptors?.every((field) => field.count === count)
        || { message: 'Urban climate field slices do not match the grid support.', path: 'templates.field' };
    }
  }]
});
