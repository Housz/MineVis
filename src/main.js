import { DataRegistry } from './core/datasets/DataRegistry.js';
import { DataNodeDefinitions } from './core/nodes/DataNodes.js';
import { OperatorNodeDefinitions } from './core/operators/OperatorNodes.js';
import { ModuleNodeDefinitions } from './core/modules/ModuleNodes.js';
import { NodeDefinitionRegistry } from './core/graph/NodeDefinitionRegistry.js';
import { NodeDiscoveryIndex } from './core/discovery/NodeDiscoveryIndex.js';
import { GRAPH_SCHEMA_VERSION, GraphModel } from './core/graph/GraphModel.js';
import { listBuiltInGraphs } from './core/graph/BuiltInGraphRegistry.js';
import { NodeEditor } from './ui/NodeEditor.js';
import { Inspector } from './ui/Inspector.js';
import { NodeLibraryPicker } from './ui/NodeLibraryPicker.js';
import { appPagePath } from './utils/appPath.js';
import mineVisLogoUrl from './assets/MineVisLogo.png';
import { renderLucideIcons } from './ui/LucideIcons.js';

const app = document.querySelector('#app');
app.innerHTML = `
  <div id="layout" class="fill-layout">
    <header class="editor-toolbar">
      <div class="editor-toolbar-start">
        <div class="editor-brand">
          <img class="editor-logo" src="${mineVisLogoUrl}" alt="" aria-hidden="true" />
          <span>MineVis Editor</span>
        </div>
        <span class="toolbar-divider" aria-hidden="true"></span>
        <div class="toolbar-group toolbar-create-group" aria-label="Create nodes">
          <button id="add-data-node" class="toolbar-button node-library-trigger kind-data" type="button" aria-haspopup="dialog" aria-expanded="false">
            <i data-lucide="database" aria-hidden="true"></i>
            <span>Data</span>
            <i class="node-library-trigger-chevron" data-lucide="chevron-down" aria-hidden="true"></i>
          </button>
          <button id="add-operator-node" class="toolbar-button node-library-trigger kind-operator" type="button" aria-haspopup="dialog" aria-expanded="false">
            <i data-lucide="workflow" aria-hidden="true"></i>
            <span>Operator</span>
            <i class="node-library-trigger-chevron" data-lucide="chevron-down" aria-hidden="true"></i>
          </button>
          <button id="btn-add-module-node" class="toolbar-button" type="button">
            <i data-lucide="box" aria-hidden="true"></i>
            <span>Add module</span>
          </button>
        </div>
      </div>
      <div class="editor-toolbar-actions">
        <div class="toolbar-group toolbar-file-group" aria-label="Graph file actions">
          <button id="btn-save" class="toolbar-button" type="button">
            <i data-lucide="save" aria-hidden="true"></i>
            <span>Save graph</span>
          </button>
          <label class="toolbar-select toolbar-graph-select">
            <span>Built-in graph</span>
            <select id="built-in-graph-select" aria-label="Load built-in graph">
              <option value="">Load built-in graph...</option>
            </select>
          </label>
          <button id="btn-load-json" class="toolbar-button" type="button">
            <i data-lucide="folder-open" aria-hidden="true"></i>
            <span>Load JSON</span>
          </button>
          <input id="graph-file-input" type="file" accept=".json,application/json" hidden />
        </div>
        <span class="toolbar-divider" aria-hidden="true"></span>
        <button id="btn-open-preview" class="toolbar-button toolbar-preview-button" type="button">
          <i data-lucide="external-link" aria-hidden="true"></i>
          <span>Open Preview</span>
        </button>
      </div>
    </header>
    <main>
      <section id="editor" class="panel fill">
        <button
          id="btn-collapse-nodes"
          class="editor-canvas-tool"
          type="button"
          title="Collapse all nodes"
          aria-label="Collapse all nodes"
          aria-pressed="false"
        >
          <i class="collapse-action collapse-action-collapse" data-lucide="chevrons-up" aria-hidden="true"></i>
          <i class="collapse-action collapse-action-expand" data-lucide="chevrons-down" aria-hidden="true" hidden></i>
        </button>
      </section>
      <section id="inspector" class="panel inspector-panel">
        <h3>Inspector</h3>
        <div class="node-config"></div>
      </section>
    </main>
  </div>
  <dialog
    id="graph-replace-dialog"
    class="graph-replace-dialog"
    aria-labelledby="graph-replace-dialog-title"
    aria-describedby="graph-replace-dialog-message"
  >
    <form method="dialog" class="graph-replace-dialog-card">
      <h2 id="graph-replace-dialog-title">Replace current graph?</h2>
      <p id="graph-replace-dialog-message"></p>
      <div class="graph-replace-dialog-actions">
        <button class="graph-dialog-button" type="submit" value="cancel" autofocus>Cancel</button>
        <button class="graph-dialog-button graph-dialog-destructive" type="submit" value="confirm">
          Discard and load
        </button>
      </div>
    </form>
  </dialog>
`;

renderLucideIcons(app);

const definitionRegistry = new NodeDefinitionRegistry();
[...DataNodeDefinitions, ...OperatorNodeDefinitions, ...ModuleNodeDefinitions].forEach((definition) =>
  definitionRegistry.register(definition)
);
const graph = new GraphModel(definitionRegistry);

function seedGraph() {
  const roadway = graph.createNode('RoadwayDataNode', { x: 70, y: 90 });
  const sensorRegistry = graph.createNode('SensorRegistryDataNode', { x: 70, y: 300 });
  const sensorReadings = graph.createNode('SensorReadingsDataNode', { x: 70, y: 510 });
  const operator = graph.createNode('RoadwayTemperatureAnalysisOperator', { x: 680, y: 280 });
  const moduleNode = graph.createNode('ModuleNode', { x: 1260, y: 310 });
  moduleNode.params.workspaceName = 'Monitoring Workspace';
  moduleNode.label = 'Monitoring Workspace';

  graph.connect({ nodeId: roadway.id, portId: 'dataset' }, { nodeId: operator.id, portId: 'roadway' });
  graph.connect({ nodeId: sensorRegistry.id, portId: 'dataset' }, { nodeId: operator.id, portId: 'sensorRegistry' });
  graph.connect({ nodeId: sensorReadings.id, portId: 'dataset' }, { nodeId: operator.id, portId: 'sensorReadings' });
  graph.connect({ nodeId: operator.id, portId: 'operator' }, { nodeId: moduleNode.id, portId: 'function-1' });
}

const builtInGraphs = listBuiltInGraphs();
let cleanGraphSnapshot = '';

function validateGraphDocument(document, sourceName = 'graph.json') {
  if (!document || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error(`${sourceName} does not contain a graph document.`);
  }
  if (!Array.isArray(document.nodes) || !Array.isArray(document.edges)) {
    throw new Error(`${sourceName} is not a MineVis graph export.`);
  }
  const schemaVersion = Number(document.schemaVersion || 0);
  if (!Number.isFinite(schemaVersion) || schemaVersion < 0) {
    throw new Error(`${sourceName} has an invalid graph schema version.`);
  }
  if (schemaVersion > GRAPH_SCHEMA_VERSION) {
    throw new Error(
      `${sourceName} uses graph schema version ${schemaVersion}; this Editor supports version ${GRAPH_SCHEMA_VERSION}.`
    );
  }
  return document;
}

function markGraphClean() {
  cleanGraphSnapshot = graphFingerprint();
  localStorage.setItem('minevis.graph', graph.serialize());
}

function initializeGraph() {
  for (const preset of builtInGraphs) {
    try {
      graph.load(validateGraphDocument(preset.document, preset.name));
      markGraphClean();
      return;
    } catch (error) {
      console.error(`Failed to load built-in graph ${preset.name}:`, error);
    }
  }
  seedGraph();
  markGraphClean();
}

initializeGraph();

const editor = new NodeEditor(document.querySelector('#editor'), graph);
const inspector = new Inspector(document.querySelector('#inspector'));
editor.onSelect = (node) => inspector.showNode(node);
editor.onDelete = () => inspector.showNode(null);
editor.onNodeChange = (node, options = {}) => {
  if (!node) return;
  updateCollapseNodesButton();
  if (options.refreshInspector !== false && inspector.currentNode?.id === node.id) {
    inspector.showNode(node);
  }
};
inspector.onNodeChange = (node, options = {}) => {
  if (!node) return;
  editor.updateNodeView(node.id);
  updateCollapseNodesButton();
  if (options.refreshInspector && inspector.currentNode?.id === node.id) {
    inspector.showNode(node);
  }
};
graph.subscribe((change) => {
  editor.applyGraphChange(change);
  updateCollapseNodesButton();
  const selected = graph.getNode(editor.selectedNodeId);
  if (selected && inspector.currentNode?.id === selected.id) inspector.showNode(selected);
  if (!selected && inspector.currentNode) inspector.showNode(null);
});
editor.render();
editor.refreshDataStatuses();

const definitions = definitionRegistry.list();
const moduleDefinition = definitions.find((definition) => definition.kind === 'module');
const nodeDiscoveryIndex = new NodeDiscoveryIndex(definitions);

function editorCenterWorld() {
  const rect = document.querySelector('#editor').getBoundingClientRect();
  return editor.screenToWorld({ x: rect.width / 2, y: rect.height / 2 });
}

function addNode(typeId, position = editorCenterWorld()) {
  const node = graph.createNode(typeId, position);
  editor.setSelectedNode(node.id, { notify: false });
  inspector.showNode(node);
  return node;
}

const nodeLibraryPicker = new NodeLibraryPicker({
  index: nodeDiscoveryIndex,
  onSelect(definition, { position } = {}) {
    addNode(definition.typeId, position || editorCenterWorld());
  }
});

const dataLibraryButton = document.querySelector('#add-data-node');
const operatorLibraryButton = document.querySelector('#add-operator-node');

dataLibraryButton.addEventListener('click', () => {
  nodeLibraryPicker.toggle({ trigger: dataLibraryButton, kinds: ['data'] });
});

operatorLibraryButton.addEventListener('click', () => {
  nodeLibraryPicker.toggle({ trigger: operatorLibraryButton, kinds: ['operator'] });
});

document.querySelector('#btn-add-module-node').addEventListener('click', () => {
  nodeLibraryPicker.close({ restoreFocus: false });
  if (moduleDefinition) addNode(moduleDefinition.typeId);
});

editor.onCanvasContextMenu = (event) => {
  nodeLibraryPicker.open({
    kinds: ['data', 'operator', 'module'],
    position: event.world,
    clientPoint: { x: event.clientX, y: event.clientY }
  });
};

const collapseNodesButton = document.querySelector('#btn-collapse-nodes');

function allNodesCollapsed() {
  return graph.nodes.length > 0 && graph.nodes.every((node) => node.params?.uiCollapsed === true);
}

function updateCollapseNodesButton() {
  const collapsed = allNodesCollapsed();
  const action = collapsed ? 'Expand all nodes' : 'Collapse all nodes';
  collapseNodesButton.disabled = graph.nodes.length === 0;
  collapseNodesButton.title = action;
  collapseNodesButton.setAttribute('aria-label', action);
  collapseNodesButton.setAttribute('aria-pressed', String(collapsed));
  collapseNodesButton.querySelector('.collapse-action-collapse')?.toggleAttribute('hidden', collapsed);
  collapseNodesButton.querySelector('.collapse-action-expand')?.toggleAttribute('hidden', !collapsed);
}

['pointerdown', 'pointerup', 'wheel', 'contextmenu'].forEach((eventName) => {
  collapseNodesButton.addEventListener(eventName, (event) => event.stopPropagation());
});

collapseNodesButton.addEventListener('click', (event) => {
  event.preventDefault();
  event.stopPropagation();
  editor.setAllCollapsed(!allNodesCollapsed());
  updateCollapseNodesButton();
});

updateCollapseNodesButton();

const builtInGraphSelect = document.querySelector('#built-in-graph-select');
const builtInGraphByName = new Map(builtInGraphs.map((preset) => [preset.name, preset]));
const builtInGraphPlaceholder = builtInGraphSelect.options[0];

if (!builtInGraphs.length) {
  builtInGraphPlaceholder.textContent = 'No built-in graphs';
  builtInGraphSelect.disabled = true;
} else {
  builtInGraphs.forEach((preset) => {
    const option = document.createElement('option');
    option.value = preset.name;
    option.textContent = preset.name;
    builtInGraphSelect.appendChild(option);
  });
}

const graphReplaceDialog = document.querySelector('#graph-replace-dialog');
const graphReplaceDialogMessage = document.querySelector('#graph-replace-dialog-message');
const graphReplaceCancelButton = graphReplaceDialog.querySelector('[value="cancel"]');

function graphFingerprint() {
  const document = JSON.parse(graph.serialize());
  document.nodes.forEach((node) => {
    if (!node.params) return;
    delete node.params.semanticStatus;
    delete node.params.detectedRange;
  });
  return JSON.stringify(document);
}

function graphIsDirty() {
  return graphFingerprint() !== cleanGraphSnapshot;
}

function confirmGraphReplacement(sourceName) {
  const message = `Unsaved changes will be discarded before loading "${sourceName}".`;
  if (typeof graphReplaceDialog.showModal !== 'function') {
    return Promise.resolve(window.confirm(`${message}\n\nContinue?`));
  }

  graphReplaceDialogMessage.textContent = message;
  graphReplaceDialog.returnValue = 'cancel';
  return new Promise((resolve) => {
    graphReplaceDialog.addEventListener(
      'close',
      () => resolve(graphReplaceDialog.returnValue === 'confirm'),
      { once: true }
    );
    graphReplaceDialog.showModal();
    requestAnimationFrame(() => graphReplaceCancelButton.focus());
  });
}

function reportGraphLoadError(sourceName, error) {
  console.error(`Failed to load ${sourceName}:`, error);
  alert(`Failed to load ${sourceName}: ${error.message || error}`);
}

async function loadGraphDocument(document, sourceName) {
  const validated = validateGraphDocument(document, sourceName);
  if (graphIsDirty() && !(await confirmGraphReplacement(sourceName))) return false;

  graph.load(validated);
  editor.setSelectedNode(null, { notify: false });
  inspector.showNode(null);
  markGraphClean();
  updateCollapseNodesButton();
  return true;
}

document.querySelector('#btn-save').addEventListener('click', () => {
  const json = graph.serialize();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'graph.json';
  anchor.click();
  URL.revokeObjectURL(url);
  markGraphClean();
});

builtInGraphSelect.addEventListener('change', async () => {
  const presetName = builtInGraphSelect.value;
  builtInGraphSelect.value = '';
  if (!presetName) return;
  const preset = builtInGraphByName.get(presetName);
  if (!preset) return;
  try {
    await loadGraphDocument(preset.document, preset.name);
  } catch (error) {
    reportGraphLoadError(preset.name, error);
  }
});

const graphFileInput = document.querySelector('#graph-file-input');
document.querySelector('#btn-load-json').addEventListener('click', () => {
  graphFileInput.value = '';
  graphFileInput.click();
});

graphFileInput.addEventListener('change', async () => {
  const file = graphFileInput.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    await loadGraphDocument(parsed, file.name || 'graph.json');
  } catch (error) {
    reportGraphLoadError(file.name || 'graph.json', error);
  } finally {
    graphFileInput.value = '';
  }
});
document.querySelector('#btn-open-preview').addEventListener('click', () => {
  const json = graph.serialize();
  localStorage.setItem('minevis.graph', json);
  window.open(appPagePath('preview.html'), 'minevis-preview');
});

window.minevisGraph = graph;
window.minevisEditor = editor;
window.minevisRegistry = new DataRegistry();
