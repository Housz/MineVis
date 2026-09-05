function MATPOWERCaseAdapter(command, matpower_path, case_path, output_path, case_hash, varargin)
  if nargin < 5
    error('MATPOWERCaseAdapter requires command, MATPOWER path, case path, output path, and case hash.');
  endif
  addpath(genpath(matpower_path));
  define_constants;
  mpc = loadcase(case_path);
  version_info = mpver();
  case_id = 'case30';

  switch lower(command)
    case 'prepare'
      prepare_case(mpc, case_id, case_hash, version_info, output_path);
    case 'run'
      if numel(varargin) < 2
        error('run requires load scale and outage branch row.');
      endif
      load_scale = varargin{1};
      outage_row = varargin{2};
      execution_mode = 'live';
      if numel(varargin) >= 3
        execution_mode = varargin{3};
      endif
      envelope = run_scenario(mpc, case_id, case_hash, version_info, load_scale, outage_row, execution_mode);
      write_json(output_path, envelope);
    case 'validate'
      summary = validate_case(mpc, case_id, case_hash, version_info);
      write_json(output_path, summary);
    otherwise
      error('Unknown MATPOWERCaseAdapter command: %s', command);
  endswitch
endfunction

function prepare_case(mpc, case_id, case_hash, version_info, output_dir)
  if exist(output_dir, 'dir') ~= 7
    mkdir(output_dir);
  endif
  scenario_dir = fullfile(output_dir, 'scenarios');
  if exist(scenario_dir, 'dir') ~= 7
    mkdir(scenario_dir);
  endif
  network = build_network(mpc, case_id, case_hash);
  operating = build_operating_state(mpc, case_id, case_hash);
  write_json(fullfile(output_dir, 'power_network.json'), network);
  write_json(fullfile(output_dir, 'power_operating_state.json'), operating);
  scales = 1.00:0.05:1.50;
  success_count = 0;
  failure_count = 0;
  for scale_index = 1:numel(scales)
    load_scale = scales(scale_index);
    scale_code = round(load_scale * 100);
    baseline_run = run_scenario(mpc, case_id, case_hash, version_info, load_scale, 0, 'precomputed');
    write_json(fullfile(scenario_dir, sprintf('raw-load-%03d-outage-none.json', scale_code)), baseline_run);
    if baseline_run.success
      success_count += 1;
    else
      failure_count += 1;
    endif
    for branch_row = 1:rows(mpc.branch)
      branch_run = run_scenario(mpc, case_id, case_hash, version_info, load_scale, branch_row, 'precomputed');
      write_json(fullfile(scenario_dir, sprintf('raw-load-%03d-outage-BR_%03d.json', scale_code, branch_row)), branch_run);
      if branch_run.success
        success_count += 1;
      else
        failure_count += 1;
      endif
    endfor
  endfor
  baseline = run_scenario(mpc, case_id, case_hash, version_info, 1.0, 0, 'precomputed');
  manifest = struct();
  manifest.schemaVersion = 1;
  manifest.bundleType = 'matpower-case';
  manifest.caseId = case_id;
  manifest.caseHash = case_hash;
  manifest.matpowerVersion = version_string(version_info);
  manifest.baseMVA = mpc.baseMVA;
  manifest.counts = struct('busCount', rows(mpc.bus), 'generatorCount', rows(mpc.gen), 'branchCount', rows(mpc.branch), 'gencostCount', rows(mpc.gencost), 'scenarioCount', numel(scales) * (rows(mpc.branch) + 1), 'successfulScenarioCount', success_count, 'failedScenarioCount', failure_count);
  manifest.assets = struct('network', 'power_network.json', 'operatingState', 'power_operating_state.json', 'layout', 'visualization_layout.json', 'scenarioIndex', 'scenario_index.json', 'quality', 'quality.json');
  manifest.baselineScenarioId = baseline.scenario.scenarioId;
  write_json(fullfile(output_dir, 'manifest.json'), manifest);
  quality = struct();
  quality.schemaVersion = 1;
  quality.caseId = case_id;
  quality.caseHash = case_hash;
  quality.matpowerVersion = version_string(version_info);
  quality.sourceDimensions = struct('busRows', rows(mpc.bus), 'busColumns', columns(mpc.bus), 'generatorRows', rows(mpc.gen), 'generatorColumns', columns(mpc.gen), 'branchRows', rows(mpc.branch), 'branchColumns', columns(mpc.branch), 'gencostRows', rows(mpc.gencost), 'gencostColumns', columns(mpc.gencost));
  quality.baselineSuccess = baseline.success;
  quality.baselineMaximumLoadingRatio = maximum_loading(baseline.branchResults);
  quality.scenarioCount = numel(scales) * (rows(mpc.branch) + 1);
  quality.successfulScenarioCount = success_count;
  quality.failedScenarioCount = failure_count;
  quality.diagnostics = {};
  write_json(fullfile(output_dir, 'quality.json'), quality);
endfunction

function summary = validate_case(mpc, case_id, case_hash, version_info)
  cases = [struct('loadScale', 1.0, 'outageRow', 0), struct('loadScale', 1.5, 'outageRow', 0), struct('loadScale', 1.0, 'outageRow', 10), struct('loadScale', 1.5, 'outageRow', 10)];
  runs = repmat(struct(), numel(cases), 1);
  for index = 1:numel(cases)
    runs(index) = run_scenario(mpc, case_id, case_hash, version_info, cases(index).loadScale, cases(index).outageRow, 'validation');
  endfor
  summary = struct('caseId', case_id, 'caseHash', case_hash, 'matpowerVersion', version_string(version_info), 'baseMVA', mpc.baseMVA, 'busSize', [rows(mpc.bus), columns(mpc.bus)], 'generatorSize', [rows(mpc.gen), columns(mpc.gen)], 'branchSize', [rows(mpc.branch), columns(mpc.branch)], 'gencostSize', [rows(mpc.gencost), columns(mpc.gencost)], 'runs', runs);
endfunction

function network = build_network(mpc, case_id, case_hash)
  define_constants;
  buses = repmat(struct(), rows(mpc.bus), 1);
  for index = 1:rows(mpc.bus)
    row = mpc.bus(index, :);
    buses(index) = struct('id', bus_id(row(BUS_I)), 'sourceIndex', index, 'busNumber', row(BUS_I), 'busType', bus_type_name(row(BUS_TYPE)), 'baseKV', row(BASE_KV), 'area', row(BUS_AREA), 'zone', row(ZONE), 'vmax', row(VMAX), 'vmin', row(VMIN));
  endfor
  branches = repmat(struct(), rows(mpc.branch), 1);
  for index = 1:rows(mpc.branch)
    row = mpc.branch(index, :);
    tap_raw = row(TAP);
    branches(index) = struct('id', branch_id(index), 'sourceIndex', index, 'fromBusId', bus_id(row(F_BUS)), 'toBusId', bus_id(row(T_BUS)), 'r', row(BR_R), 'x', row(BR_X), 'b', row(BR_B), 'rateA', row(RATE_A), 'rateB', row(RATE_B), 'rateC', row(RATE_C), 'tapRatioRaw', tap_raw, 'effectiveTapRatio', conditional(tap_raw == 0, 1, tap_raw), 'phaseShift', row(SHIFT), 'status', row(BR_STATUS), 'angmin', row(ANGMIN), 'angmax', row(ANGMAX));
  endfor
  generators = repmat(struct(), rows(mpc.gen), 1);
  for index = 1:rows(mpc.gen)
    row = mpc.gen(index, :);
    generators(index) = struct('id', generator_id(index), 'sourceIndex', index, 'busId', bus_id(row(GEN_BUS)), 'pmax', row(PMAX), 'pmin', row(PMIN), 'qmax', row(QMAX), 'qmin', row(QMIN), 'status', row(GEN_STATUS), 'mBase', row(MBASE), 'cost', generator_cost(mpc, index));
  endfor
  network = struct('schemaVersion', 1, 'caseId', case_id, 'caseHash', case_hash, 'baseMVA', mpc.baseMVA, 'buses', buses, 'branches', branches, 'generators', generators);
endfunction

function operating = build_operating_state(mpc, case_id, case_hash)
  define_constants;
  bus_states = repmat(struct(), rows(mpc.bus), 1);
  for index = 1:rows(mpc.bus)
    row = mpc.bus(index, :);
    bus_states(index) = struct('busId', bus_id(row(BUS_I)), 'pd', row(PD), 'qd', row(QD), 'gs', row(GS), 'bs', row(BS), 'vmInitial', row(VM), 'vaInitial', row(VA));
  endfor
  generator_states = repmat(struct(), rows(mpc.gen), 1);
  for index = 1:rows(mpc.gen)
    row = mpc.gen(index, :);
    generator_states(index) = struct('generatorId', generator_id(index), 'busId', bus_id(row(GEN_BUS)), 'pg', row(PG), 'qg', row(QG), 'vg', row(VG), 'status', row(GEN_STATUS));
  endfor
  branch_states = repmat(struct(), rows(mpc.branch), 1);
  for index = 1:rows(mpc.branch)
    branch_states(index) = struct('branchId', branch_id(index), 'status', mpc.branch(index, BR_STATUS));
  endfor
  operating = struct('schemaVersion', 1, 'caseId', case_id, 'caseHash', case_hash, 'busStates', bus_states, 'generatorStates', generator_states, 'branchStates', branch_states);
endfunction

function envelope = run_scenario(mpc_source, case_id, case_hash, version_info, load_scale, outage_row, execution_mode)
  define_constants;
  envelope = empty_run();
  outage_id = '';
  if outage_row > 0 && outage_row <= rows(mpc_source.branch)
    outage_id = branch_id(outage_row);
  endif
  envelope.engine = struct('name', 'MATPOWER', 'version', version_string(version_info), 'solver', 'AC-NR', 'executionMode', execution_mode);
  envelope.scenario = struct('scenarioId', scenario_id(case_id, load_scale, outage_id), 'caseId', case_id, 'caseHash', case_hash, 'loadScale', load_scale, 'outageBranchId', outage_id);
  if ~isfinite(load_scale) || load_scale < 1.0 || load_scale > 1.5
    envelope.diagnostics = {'Load scale must be between 1.0 and 1.5.'};
    return;
  endif
  if outage_row < 0 || outage_row > rows(mpc_source.branch)
    envelope.diagnostics = {'Outage branch row is invalid.'};
    return;
  endif
  if outage_row > 0 && mpc_source.branch(outage_row, BR_STATUS) == 0
    envelope.diagnostics = {'The selected branch is already out of service in the source case.'};
    return;
  endif
  mpc = mpc_source;
  mpc.bus(:, PD) = mpc_source.bus(:, PD) * load_scale;
  mpc.bus(:, QD) = mpc_source.bus(:, QD) * load_scale;
  if outage_row > 0
    mpc.branch(outage_row, BR_STATUS) = 0;
  endif
  options = mpoption('pf.alg', 'NR', 'verbose', 0, 'out.all', 0);
  started = tic();
  try
    results = runpf(mpc, options);
    envelope.elapsedMs = toc(started) * 1000;
    envelope.success = logical(results.success);
    if ~results.success
      envelope.diagnostics = {'MATPOWER AC power flow did not converge.'};
      return;
    endif
    envelope.busResults = result_buses(results);
    envelope.generatorResults = result_generators(results);
    envelope.branchResults = result_branches(results, mpc_source);
    envelope.summary = result_summary(envelope, mpc_source);
  catch err
    envelope.elapsedMs = toc(started) * 1000;
    envelope.success = false;
    envelope.diagnostics = {err.message};
  end_try_catch
endfunction

function rows_out = result_buses(results)
  define_constants;
  rows_out = repmat(struct(), rows(results.bus), 1);
  for index = 1:rows(results.bus)
    row = results.bus(index, :);
    rows_out(index) = struct('busId', bus_id(row(BUS_I)), 'vm', row(VM), 'va', row(VA));
  endfor
endfunction

function rows_out = result_generators(results)
  define_constants;
  rows_out = repmat(struct(), rows(results.gen), 1);
  for index = 1:rows(results.gen)
    row = results.gen(index, :);
    rows_out(index) = struct('generatorId', generator_id(index), 'busId', bus_id(row(GEN_BUS)), 'pg', row(PG), 'qg', row(QG), 'status', row(GEN_STATUS));
  endfor
endfunction

function rows_out = result_branches(results, source)
  define_constants;
  rows_out = repmat(struct(), rows(results.branch), 1);
  for index = 1:rows(results.branch)
    row = results.branch(index, :);
    rate_a = source.branch(index, RATE_A);
    sf = sqrt(row(PF)^2 + row(QF)^2);
    st = sqrt(row(PT)^2 + row(QT)^2);
    loading = NaN;
    rating_status = 'unbounded';
    if rate_a > 0
      loading = max(sf, st) / rate_a;
      rating_status = 'rated';
    endif
    rows_out(index) = struct('branchId', branch_id(index), 'fromBusId', bus_id(row(F_BUS)), 'toBusId', bus_id(row(T_BUS)), 'pf', row(PF), 'qf', row(QF), 'pt', row(PT), 'qt', row(QT), 'status', row(BR_STATUS), 'loadingRatio', loading, 'ratingStatus', rating_status);
  endfor
endfunction

function summary = result_summary(envelope, source)
  define_constants;
  bus_vm = [envelope.busResults.vm];
  loading = [envelope.branchResults.loadingRatio];
  loading = loading(isfinite(loading));
  summary = struct('totalPd', sum(source.bus(:, PD)) * envelope.scenario.loadScale, 'totalQd', sum(source.bus(:, QD)) * envelope.scenario.loadScale, 'minimumVm', min(bus_vm), 'maximumVm', max(bus_vm), 'maximumLoadingRatio', conditional(isempty(loading), NaN, max(loading)), 'overloadedBranchCount', sum(loading > 1), 'activePowerLoss', sum([envelope.branchResults.pf] + [envelope.branchResults.pt]));
endfunction

function result = generator_cost(mpc, index)
  define_constants;
  result = struct('model', NaN, 'startup', NaN, 'shutdown', NaN, 'coefficients', []);
  if isempty(mpc.gencost) || index > rows(mpc.gencost)
    return;
  endif
  row = mpc.gencost(index, :);
  count = max(0, round(row(NCOST)));
  result.model = row(MODEL);
  result.startup = row(STARTUP);
  result.shutdown = row(SHUTDOWN);
  if count > 0 && COST + count - 1 <= columns(row)
    result.coefficients = row(COST:(COST + count - 1));
  endif
endfunction

function value = maximum_loading(branch_results)
  if isempty(branch_results)
    value = NaN;
    return;
  endif
  values = [branch_results.loadingRatio];
  values = values(isfinite(values));
  value = conditional(isempty(values), NaN, max(values));
endfunction

function run = empty_run()
  run = struct('engine', struct('name', 'MATPOWER', 'version', '', 'solver', 'AC-NR', 'executionMode', ''), 'scenario', struct('scenarioId', '', 'caseId', '', 'caseHash', '', 'loadScale', 1, 'outageBranchId', ''), 'success', false, 'elapsedMs', 0, 'diagnostics', {{}}, 'busResults', [], 'generatorResults', [], 'branchResults', [], 'summary', struct('totalPd', NaN, 'totalQd', NaN, 'minimumVm', NaN, 'maximumVm', NaN, 'maximumLoadingRatio', NaN, 'overloadedBranchCount', NaN, 'activePowerLoss', NaN));
endfunction

function value = conditional(condition, yes_value, no_value)
  if condition
    value = yes_value;
  else
    value = no_value;
  endif
endfunction

function id = bus_id(value)
  id = sprintf('BUS_%d', round(value));
endfunction

function id = branch_id(index)
  id = sprintf('BR_%03d', index);
endfunction

function id = generator_id(index)
  id = sprintf('GEN_%03d', index);
endfunction

function id = scenario_id(case_id, load_scale, outage_id)
  if isempty(outage_id)
    outage_id = 'none';
  endif
  id = sprintf('%s:load-%03d:outage-%s', case_id, round(load_scale * 100), outage_id);
endfunction

function name = bus_type_name(value)
  define_constants;
  if value == REF
    name = 'REF';
  elseif value == PV
    name = 'PV';
  elseif value == PQ
    name = 'PQ';
  else
    name = 'NONE';
  endif
endfunction

function value = version_string(info)
  if isstruct(info) && isfield(info, 'Version')
    value = info.Version;
  elseif ischar(info)
    value = info;
  else
    value = '8.1';
  endif
endfunction

function write_json(path, value)
  text = jsonencode(value, 'ConvertInfAndNaN', true);
  file_id = fopen(path, 'w');
  if file_id < 0
    error('Cannot write JSON file: %s', path);
  endif
  unwind_protect
    fwrite(file_id, text, 'char');
  unwind_protect_cleanup
    fclose(file_id);
  end_unwind_protect
endfunction
