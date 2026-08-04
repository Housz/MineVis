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

Keep the primary class limited to Spatial, Topological, Temporal, or Simulation. Use the lightweight task-family codes ENV, VENT, HAZ, GEO, INFRA, PROD, MOB, and ROBOT for project-oriented discovery; one Operator may belong to several task families.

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
