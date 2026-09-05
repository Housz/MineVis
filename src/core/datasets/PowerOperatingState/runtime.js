import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

export class PowerOperatingStateDataset extends BaseSemanticDataset {
  constructor({ operatingState = {}, manifest = {}, contract = null, templates = {}, roleMapping = {}, validation = null, source = null, adaptorResults = null } = {}) {
    super({
      type: 'PowerOperatingStateDataset',
      semanticClass: contract?.class || 'PowerOperatingState',
      taxonomyId: 'power-systems',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults,
      metadata: {
        caseId: operatingState.caseId,
        caseHash: operatingState.caseHash,
        matpowerVersion: manifest.matpowerVersion
      }
    });
    this.caseId = operatingState.caseId;
    this.caseHash = operatingState.caseHash;
    this.busStates = Object.freeze((operatingState.busStates || []).map((item) => Object.freeze({ ...item })));
    this.generatorStates = Object.freeze((operatingState.generatorStates || []).map((item) => Object.freeze({ ...item })));
    this.branchStates = Object.freeze((operatingState.branchStates || []).map((item) => Object.freeze({ ...item })));
    this.busMap = new Map(this.busStates.map((item) => [item.busId, item]));
    this.generatorMap = new Map(this.generatorStates.map((item) => [item.generatorId, item]));
    this.branchMap = new Map(this.branchStates.map((item) => [item.branchId, item]));
  }

  listBusStates() { return this.busStates; }
  listGeneratorStates() { return this.generatorStates; }
  listBranchStates() { return this.branchStates; }
  listStates() {
    return [
      ...this.busStates.map((item) => ({ subjectId: item.busId, subjectType: 'bus', ...item })),
      ...this.generatorStates.map((item) => ({ subjectId: item.generatorId, subjectType: 'generator', ...item })),
      ...this.branchStates.map((item) => ({ subjectId: item.branchId, subjectType: 'branch', ...item }))
    ];
  }
  getBusState(id) { return this.busMap.get(String(id)) || null; }
  getGeneratorState(id) { return this.generatorMap.get(String(id)) || null; }
  getBranchState(id) { return this.branchMap.get(String(id)) || null; }
  getTotalLoad() {
    return this.busStates.reduce((total, row) => ({
      pd: total.pd + (Number(row.pd) || 0),
      qd: total.qd + (Number(row.qd) || 0)
    }), { pd: 0, qd: 0 });
  }
}
