import { StateTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { PowerOperatingStateDataset } from './runtime.js';

export function materializePowerOperatingState({ contract, adaptorResults, roleMapping, sources }) {
  const bundle = adaptorResults.case?.raw || adaptorResults.operatingState?.raw || {};
  const operatingState = bundle.operatingState || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const rows = [
    ...(operatingState.busStates || []).map((item) => ({ subjectId: item.busId, subjectType: 'bus', ...item })),
    ...(operatingState.generatorStates || []).map((item) => ({ subjectId: item.generatorId, subjectType: 'generator', ...item })),
    ...(operatingState.branchStates || []).map((item) => ({ subjectId: item.branchId, subjectType: 'branch', ...item }))
  ];
  const templates = {
    state: new StateTemplate({
      id: 'state',
      label: 'Power operating conditions',
      role: 'powerOperatingState',
      data: { rows },
      roleMapping: fieldRoleMapping(mapping, ['subjectId', 'subjectType', 'pd', 'qd', 'pg', 'qg', 'vg', 'status']),
      metadata: { subjectRole: 'subjectId', valueRole: 'operatingValues' }
    })
  };
  const errors = [];
  if (!operatingState.busStates?.length) errors.push('Power Operating State has no bus states.');
  if (!operatingState.generatorStates?.length) errors.push('Power Operating State has no generator states.');
  if (!operatingState.branchStates?.length) errors.push('Power Operating State has no branch states.');
  return new PowerOperatingStateDataset({
    operatingState,
    manifest: bundle.manifest || {},
    contract,
    templates,
    roleMapping: mapping,
    validation: {
      valid: errors.length === 0,
      errors,
      warnings: [],
      diagnostics: errors.map((message) => ({ severity: 'error', code: 'power-operating-state-invalid', message })),
      summary: {
        busStateCount: operatingState.busStates?.length || 0,
        generatorStateCount: operatingState.generatorStates?.length || 0,
        branchStateCount: operatingState.branchStates?.length || 0
      }
    },
    source: { casePath: sources.case?.path },
    adaptorResults
  });
}
