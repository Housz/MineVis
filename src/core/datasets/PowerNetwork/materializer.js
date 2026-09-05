import { GraphTemplate, RegistryTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { PowerNetworkDataset } from './runtime.js';

export function materializePowerNetwork({ contract, adaptorResults, roleMapping, sources }) {
  const bundle = adaptorResults.case?.raw || adaptorResults.network?.raw || {};
  const network = bundle.network || {};
  const buses = network.buses || [];
  const branches = network.branches || [];
  const generators = network.generators || [];
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const entities = [
    ...buses.map((item) => ({ entityType: 'bus', ...item })),
    ...branches.map((item) => ({ entityType: 'branch', ...item })),
    ...generators.map((item) => ({ entityType: 'generator', ...item }))
  ];
  const templates = {
    graph: new GraphTemplate({
      id: 'graph',
      label: 'Power network topology',
      role: 'powerNetworkTopology',
      data: {
        form: 'UndirectedGraph',
        nodes: buses.map((bus) => ({ id: bus.id })),
        edges: branches.map((branch) => ({
          id: branch.id,
          source: branch.fromBusId,
          target: branch.toBusId,
          status: branch.status
        }))
      },
      roleMapping: fieldRoleMapping(mapping, ['busId', 'branchId', 'fromBusId', 'toBusId', 'status'])
    }),
    registry: new RegistryTemplate({
      id: 'registry',
      label: 'Power system entity registry',
      role: 'powerNetworkIdentity',
      data: { entities },
      roleMapping: fieldRoleMapping(mapping, ['busId', 'branchId', 'generatorId', 'busType', 'rateA', 'status']),
      metadata: { keyRole: 'id' }
    })
  };
  const errors = [];
  const warnings = [];
  const busIds = new Set(buses.map((bus) => bus.id));
  if (!buses.length || !branches.length) errors.push('Power Network graph is empty.');
  if (busIds.size !== buses.length) errors.push('Power Network bus IDs are not unique.');
  if (new Set(branches.map((branch) => branch.id)).size !== branches.length) errors.push('Power Network branch IDs are not unique.');
  branches.forEach((branch) => {
    if (!busIds.has(branch.fromBusId) || !busIds.has(branch.toBusId)) errors.push('Branch ' + branch.id + ' references an unknown bus.');
    if (branch.fromBusId === branch.toBusId) errors.push('Branch ' + branch.id + ' is an unsupported self-reference.');
  });
  generators.forEach((generator) => {
    if (!busIds.has(generator.busId)) errors.push('Generator ' + generator.id + ' references an unknown bus.');
  });
  if (branches.some((branch) => Number(branch.rateA) <= 0)) warnings.push('Some branches have no finite rateA and remain unbounded.');
  const validation = {
    valid: errors.length === 0,
    errors: [...new Set(errors)],
    warnings: [...new Set(warnings)],
    diagnostics: [
      ...[...new Set(errors)].map((message) => ({ severity: 'error', code: 'power-network-invalid', message })),
      ...[...new Set(warnings)].map((message) => ({ severity: 'warning', code: 'power-network-rating', message }))
    ],
    summary: { busCount: buses.length, branchCount: branches.length, generatorCount: generators.length, baseMVA: network.baseMVA }
  };
  return new PowerNetworkDataset({
    network,
    layout: bundle.layout || {},
    manifest: bundle.manifest || {},
    quality: bundle.quality || {},
    contract,
    templates,
    roleMapping: mapping,
    validation,
    source: { casePath: sources.case?.path },
    adaptorResults
  });
}
