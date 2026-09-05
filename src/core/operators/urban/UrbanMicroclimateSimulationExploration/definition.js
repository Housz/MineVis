import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { UrbanMicroclimateSimulationExplorationRuntime } from './runtime.js';

export const UrbanMicroclimateSimulationExplorationDefinition = defineOperator({
  RuntimeClass: UrbanMicroclimateSimulationExplorationRuntime,
  typeId: 'UrbanMicroclimateSimulationExplorationOperator',
  label: 'Urban Microclimate Simulation Exploration',
  libraryCategory: 'Simulation',
  taxonomy: {
    primaryClass: 'Simulation',
    taskFamilies: ['UCLIM'],
    keywords: ['urban', 'microclimate', 'simulation', 'temperature', 'utci', 'humidity', 'wind', 'surface', 'slice']
  },
  inputRequirements: {
    simulation: { class: 'UrbanMicroclimateSimulation', requiredTemplates: ['Geometry', 'Field', 'State'] }
  },
  ports: [
    { id: 'simulation', name: 'Urban Microclimate Simulation', direction: 'in', type: 'UrbanMicroclimateSimulationDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    support: 'surface',
    activeVariable: 'surfaceTemperatureC',
    timestep: 12,
    comparisonMode: 'single',
    comparisonTimestep: 18,
    colormap: 'heat',
    sliceAxis: 'y',
    sliceValue: 20,
    sliceThickness: 12,
    windScale: 2,
    opacity: 0.88
  },
  paramSchema: [
    { key: 'support', label: 'Spatial support', type: 'select', options: ['surface', 'air'] },
    { key: 'activeVariable', label: 'Variable', type: 'text' },
    { key: 'timestep', label: 'Simulation timestep', type: 'number' },
    { key: 'comparisonMode', label: 'Comparison', type: 'select', options: ['single', 'difference'] }
  ]
});
