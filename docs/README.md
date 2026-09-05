# MineVis Developer Documentation

This guide describes the extension boundaries of MineVis. It is intended for developers adding semantic data capabilities, visual-analytic Operators, or workspace behavior. For installation and the built-in demos, use the [project README](../README.md).

## D-O-M Development Model

MineVis separates reusable implementation from project-specific application assembly.

- **Data** provides semantic Dataset objects. A Dataset combines domain meaning, structural template bindings, validation constraints, and stable accessors used by Operators.
- **Operator** provides a reusable visual-analytic capability. It declares compatible Dataset inputs, parameters, context, processing, visual contributions, interactions, and optional semantic outputs.
- **Module** provides the runtime coordination scope. Connected root Operators become user-facing Functions in a workspace; compatible Functions share context and coordinated visual contributions.

Data Templates are internal structural vocabulary, not graph nodes. Data Nodes semanticize project sources into Dataset instances, Operator Nodes configure capabilities, and Module Nodes define how those capabilities are presented at runtime.

## Adding a Data Capability

First decide whether the project data represents an existing semantic Dataset.

- If the meaning and required accessors already exist, reuse that Dataset and add or adapt a Data Node preset.
- If the data represents a new domain concept, add a Dataset package with a semantic contract and runtime API.

A built-in Dataset package normally contains:

```text
contract.js       semantic roles and constraints
definition.js     Dataset identity and template bindings
runtime.js        stable domain accessors
materializer.js   construction of the runtime Dataset
validators.js     domain-specific validation
index.js          package exports
```

The definition binds the semantic contract to reusable Data Templates:

```js
export const ExampleDatasetDefinition = defineBuiltInDataset({
  id: 'example',
  datasetType: 'ExampleDataset',
  semanticClass: 'Example',
  taxonomyId: 'domain-category',
  DatasetClass: ExampleDataset,
  materializerId: 'Example',
  contract: ExampleContract,
  templateBindings: {
    geometry: { kind: 'Geometry', semanticRole: 'exampleGeometry' },
    registry: { kind: 'Registry', semanticRole: 'exampleEntities' }
  },
  validators: ExampleDatasetValidators
});
```

Runtime accessors should expose domain meaning rather than source-file structure. Operators should call methods such as `listEntities()`, `getEntity(id)`, or `sampleAtPoint(...)`; they should not parse files or inspect Data Node configuration.

When an authoring option is needed, register a Data Node preset against the Dataset definition:

```js
defineDataNodePreset({
  typeId: 'ExampleDataNode',
  label: 'Example Data',
  datasetId: 'example',
  representationProfile: 'default',
  discovery: {
    taskFamilies: ['ENV'],
    keywords: ['sensor', 'time-series']
  },
  sourceSlots: {},
  defaultRoleMapping: {},
  output: { portId: 'dataset', type: 'ExampleDataset' }
});
```

Task-family tags describe implemented project uses of a Data Node preset; keywords describe its common objects, measurements, and representations. They are definition metadata used by the Editor library and never enter Graph JSON.

Use the [Roadway Dataset package](../src/core/datasets/Roadway/) and [Sensor Readings Dataset package](../src/core/datasets/SensorReadings/) as references. Register new Dataset definitions through the built-in Dataset definition index and expose new Data Node definitions through the existing Data Node facade.

## Adding an Operator

Create one package for each visual-analytic capability. The minimum package contains `definition.js`, `runtime.js`, and `index.js`; add `analysis.js`, `views.js`, `sceneLayers.js`, or `panels.js` only when the capability needs them.

The node definition declares graph-facing identity, ports, parameters, and runtime construction:

```js
export const ExampleOperatorDefinition = defineOperator({
  RuntimeClass: ExampleOperatorRuntime,
  typeId: 'ExampleOperator',
  label: 'Example Analysis',
  taxonomy: {
    primaryClass: 'Spatial',
    taskFamilies: ['ENV'],
    keywords: ['sensor', 'time-series']
  },
  inputRequirements: ExampleInputRequirements,
  ports: [
    { id: 'data', name: 'Data', direction: 'in', type: 'ExampleDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {},
  paramSchema: []
});
```

Keep the primary class limited to Spatial, Topological, Temporal, or Simulation. Use the mining task-family codes ENV, VENT, HAZ, GEO, INFRA, PROD, MOB, and ROBOT for mining-oriented discovery. The UBE, UMOB, and UCLIM codes identify the Urban prototypes, while PGRID identifies the Power System prototype; one Operator may belong to several task families.

Add the explicit D-O-M manifest to the appropriate manifest registry. It describes the capability rather than its DOM or Three.js implementation:

```js
operatorManifest({
  context: {
    consumes: ['selection'],
    publishes: ['selection']
  },
  processing: { processorId: 'ExampleOperator.analysis' },
  contributions: [
    contribution('example-layer', 'main-3d-scene', 'layer', 'state', 'example')
  ],
  interactions: [
    interaction('select-example', 'Select an example entity.', ['pointer'], ['selection'])
  ]
});
```

The runtime orchestrates existing services. Its `attach(...)` method reads Dataset accessors, registers contributions and context subscriptions, and creates views or scene layers. Its cleanup path must release panels, subscriptions, Three.js resources, chart instances, and derived outputs. Keep analysis logic separate from DOM and rendering code when it can be tested independently.

Visual contributions must have stable IDs and declare their host, kind, semantic role, object system, visual channels, and composition behavior. Use shared Runtime UI, chart, selection, scene-layer, and panel-host services instead of implementing a second window or interaction lifecycle inside an Operator.

The [Roadway Scalar State Analysis package](../src/core/operators/environmental/RoadwayScalarStateAnalysis/) is the primary compact reference for Dataset inputs, shared selection, a 3D contribution, controls, a sensor list, and a linked time-series chart.

## Urban Transferability Prototype

The Urban domain demonstrates that the same six Data Templates and D-O-M runtime can support a non-mining domain through new semantic contracts and capability packages. It is intentionally divided into three physically independent scenarios:

- **Urban Energy Analysis**: four building-energy Datasets and three Spatial/Temporal Operators for Kalasatama buildings.
- **Urban Mobility and Climate Analysis**: `UrbanMobilityNetworkDataset`, `UrbanClimateProjectionDataset`, and derived `NetworkConditionStateDataset`, coordinated by two Topological and two Simulation Operators.
- **Urban Microclimate Simulation Analysis**: `UrbanMicroclimateSimulationDataset` and a Simulation Operator for Punavuori surface, air, wind, and timestep exploration.

The mobility workspace contains the reference Dataset-closure chain:

```text
Urban Mobility Network + Urban Climate Projection
  -> Winter Mobility Condition Analysis
  -> Network Condition State
  -> Urban Route and Reachability Analysis
```

The upstream Simulation Operator publishes a new immutable Dataset revision when its model case, metric, or aggregation changes. The downstream Topological Operator consumes that Dataset through `DatasetChannel` and updates edge costs without reconstructing the workspace.

Use these built-in graphs to inspect the complete configurations:

```text
Urban_Energy_Analysis.json
Urban_Mobility_Climate_Analysis.json
Urban_Microclimate_Simulation.json
## Power System Transferability Prototype

The Power System workspace demonstrates a second non-mining instantiation that does not depend on domain Geometry or Three.js. A MATPOWER case is semanticized into two distinct source Datasets:

    case30.m
      -> Power Network (Graph + Registry)
      -> Power Operating State (State)

The configured Dataset-closure chain is:

    Power Network + Power Operating State
      -> Power Flow Scenario Analysis
      -> Power Flow State
      -> Power Flow Distribution Analysis

Power Flow Scenario Analysis wraps MATPOWER 8.1 AC power flow as its external specialist processing core. The downstream distribution Operator consumes only the semantic PowerFlowStateDataset; it neither reads MATPOWER output nor invokes the solver.

Use Power_System_Analysis.json to inspect the complete configuration. Runtime assets are stored in public/data/powergrid/case30/. The local MATPOWER installation and raw case belong in gitignored local-data/powergrid/.

Prepare or verify the static scenario catalog with:

    npm run prepare:powergrid
    npm run test:powergrid:matpower

For local live execution, start the restricted Octave/MATPOWER companion service in a second terminal:

    npm run powergrid:engine

When the companion service is unavailable or its case hash differs, Preview transparently uses the matching precomputed MATPOWER catalog and labels the execution mode accordingly.

Implementation references:

    src/core/datasets/PowerNetwork/
    src/core/datasets/PowerOperatingState/
    src/core/datasets/PowerFlowState/
```

Runtime assets are stored in `public/data/urban/`. Raw CityGML/XLSX sources belong in the gitignored `local-data/urban/` directory and are prepared with `npm run prepare:urban`. Raw GeoJSON, SHP, NetCDF, and VTU sources belong in the external `local-data/urban-mobility-climate/` directory and are prepared with `npm run prepare:urban:mobility-climate`. Preparation-only Python dependencies are listed in `scripts/requirements-urban.txt`; they are not needed by the browser runtime or production build.

The implementation references are:

```text
src/core/datasets/UrbanBuilding/
src/core/datasets/UrbanMobilityNetwork/
src/core/datasets/UrbanClimateProjection/
src/core/datasets/UrbanMicroclimateSimulation/
src/core/datasets/NetworkConditionState/
src/core/operators/urban/
```
## Modules and Workspaces

Most extensions do not require a new Module type. Connect configured Operator outputs to the existing Module Node. During compilation:

- root Operators become Functions;
- upstream Operator dependencies remain part of the Function plan;
- declared context keys coordinate compatible Functions;
- visual contributions are registered with the workspace manager;
- semantic Operator outputs may satisfy downstream inputs through dataset closure.

The workspace owns Function and contribution lifecycle. Operators must not assume they are the only active capability, directly manipulate another Operator, or use global selection state outside declared shared-context keys.

Add a new Module definition only when the application requires a genuinely different workspace compilation or coordination policy, not merely a different set of Functions.

## Registration and Checks

Keep the public facades stable: Data Node, Operator, and Module definitions are aggregated through their existing index files and exported through the established import paths. Do not change existing `typeId`, port IDs, Dataset types, or graph-facing defaults when adding a capability.

Run the minimum architecture checks before submitting an extension:

```bash
npm run check:architecture
npm run test:operators
npm run build
```

Add focused unit or browser tests when the extension introduces new processing, interaction, context coordination, or visual-contribution lifecycle behavior.
