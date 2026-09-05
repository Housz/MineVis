import { contribution, interaction, operatorManifest } from './manifestUtils.js';

const urbanContext = {
  consumes: [
    'selectedUrbanBuilding', 'selection', 'selectionSet', 'hoveredSelection',
    'activeUrbanEnergyMetric', 'urbanYear', 'urbanMonth', 'urbanEnergyRangeFilter'
  ],
  publishes: [
    'selectedUrbanBuilding', 'selection', 'selectionSet', 'hoveredSelection',
    'activeUrbanEnergyMetric', 'urbanYear', 'urbanMonth', 'urbanEnergyRangeFilter'
  ]
};

const mobilityClimateContext = {
  consumes: [
    'selectedUrbanRoadSegment', 'selectedUrbanJunction', 'selectedUrbanClimateCell',
    'selectedUrbanLocation', 'selectedUrbanRoute', 'urbanRouteStart', 'urbanRouteEnd',
    'urbanMobilityMode', 'urbanModelCase', 'activeUrbanConditionMetric',
    'activeUrbanClimateVariable', 'urbanClimateRangeFilter',
    'selectedMicroclimateCell', 'microclimateVariable', 'microclimateTimestep',
    'microclimateSupport', 'microclimateSlice', 'selection'
  ],
  publishes: [
    'selectedUrbanRoadSegment', 'selectedUrbanJunction', 'selectedUrbanClimateCell',
    'selectedUrbanLocation', 'selectedUrbanRoute', 'urbanRouteStart', 'urbanRouteEnd',
    'urbanMobilityMode', 'urbanModelCase', 'activeUrbanConditionMetric',
    'activeUrbanClimateVariable', 'urbanClimateRangeFilter',
    'selectedMicroclimateCell', 'microclimateVariable', 'microclimateTimestep',
    'microclimateSupport', 'microclimateSlice', 'selection'
  ]
};

const buildingSelection = interaction(
  'select-urban-building',
  'Select one or more urban buildings in the 3D layer, list, or chart.',
  ['selection', 'selectionSet'],
  ['selectedUrbanBuilding', 'selection', 'selectionSet', 'hoveredSelection']
);

export const UrbanOperatorManifests = new Map([
  ['BuildingEnergyMappingOperator', operatorManifest({
    context: urbanContext,
    processing: {
      processorId: 'BuildingEnergyMappingOperator.energy-profile-mapping',
      inputs: ['building', 'energyProfile'],
      result: 'buildingEnergyMap'
    },
    contributions: [
      contribution('building-energy-layer', 'main-3d-scene', 'layer', 'state', 'urbanBuildingEnergy', { color: 'activeUrbanEnergyMetric', opacity: 'coverage' }),
      contribution('building-energy-distribution', 'bottom-panel', 'chart', 'detail', 'buildingEnergyProfile'),
      contribution('building-energy-controls', 'right-panel', 'control', 'control', 'urbanBuildingEnergy'),
      contribution('building-energy-detail', 'right-panel', 'panel', 'detail', 'urbanBuilding'),
      contribution('building-energy-summary', 'right-panel', 'panel', 'detail', 'buildingEnergyProfile'),
      contribution('building-energy-legend', 'legend', 'legend', 'legend', 'urbanBuildingEnergy')
    ],
    interactions: [
      buildingSelection,
      interaction('filter-building-energy', 'Filter building energy values or categories.', ['activeUrbanEnergyMetric'], ['activeUrbanEnergyMetric', 'urbanEnergyRangeFilter'])
    ]
  })],
  ['BuildingConsumptionTrendAnalysisOperator', operatorManifest({
    context: urbanContext,
    processing: {
      processorId: 'BuildingConsumptionTrendAnalysisOperator.measured-consumption-trend',
      inputs: ['building', 'consumption'],
      result: 'buildingConsumptionTrend'
    },
    contributions: [
      contribution('consumption-availability-layer', 'main-3d-scene', 'layer', 'state', 'urbanBuildingConsumption', { color: 'activeUrbanEnergyMetric', opacity: 'dataAvailability' }),
      contribution('consumption-trend-chart', 'bottom-panel', 'chart', 'detail', 'urbanBuildingConsumption'),
      contribution('heka-building-list', 'right-panel', 'panel', 'detail', 'urbanBuildingConsumption'),
      contribution('consumption-controls', 'right-panel', 'control', 'control', 'urbanBuildingConsumption'),
      contribution('consumption-detail', 'right-panel', 'panel', 'detail', 'urbanBuildingConsumption'),
      contribution('consumption-legend', 'legend', 'legend', 'legend', 'urbanBuildingConsumption')
    ],
    interactions: [
      buildingSelection,
      interaction('compare-building-consumption', 'Compare annual HEKA consumption for up to eight buildings.', ['selectionSet', 'urbanYear'], ['selectionSet', 'selectedUrbanBuilding', 'urbanYear', 'activeUrbanEnergyMetric'])
    ]
  })],
  ['HeatingDemandProjectionAnalysisOperator', operatorManifest({
    context: urbanContext,
    processing: {
      processorId: 'HeatingDemandProjectionAnalysisOperator.published-demand-projection',
      inputs: ['building', 'projection'],
      result: 'buildingHeatingDemandProjectionView'
    },
    contributions: [
      contribution('heating-projection-layer', 'main-3d-scene', 'layer', 'state', 'urbanHeatingDemandProjection', { color: 'urbanYear', opacity: 'projectionStatus' }),
      contribution('annual-projection-chart', 'bottom-panel', 'chart', 'detail', 'urbanHeatingDemandProjection'),
      contribution('monthly-heating-chart', 'bottom-panel', 'chart', 'detail', 'urbanHeatingDemandProjection'),
      contribution('projection-controls', 'right-panel', 'control', 'control', 'urbanHeatingDemandProjection'),
      contribution('projection-detail', 'right-panel', 'panel', 'detail', 'urbanHeatingDemandProjection'),
      contribution('projection-summary', 'right-panel', 'panel', 'detail', 'urbanHeatingDemandProjection'),
      contribution('projection-legend', 'legend', 'legend', 'legend', 'urbanHeatingDemandProjection')
    ],
    interactions: [
      buildingSelection,
      interaction('inspect-heating-projection', 'Change the published projection year and monthly demand view.', ['selectionSet', 'urbanYear', 'urbanMonth'], ['urbanYear', 'urbanMonth', 'activeUrbanEnergyMetric'])
    ]
  })],
  ['UrbanMobilityNetworkOverviewOperator', operatorManifest({
    context: mobilityClimateContext,
    processing: {
      processorId: 'UrbanMobilityNetworkOverviewOperator.network-overview',
      inputs: ['network'],
      result: 'urbanMobilityNetworkView'
    },
    contributions: [
      contribution('urban-network-layer', 'main-3d-scene', 'layer', 'state', 'urbanMobilityNetwork'),
      contribution('urban-network-map', 'bottom-panel', 'topology-view', 'detail', 'urbanMobilityNetwork'),
      contribution('urban-network-controls', 'right-panel', 'control', 'control', 'urbanMobilityNetwork'),
      contribution('urban-network-detail', 'right-panel', 'panel', 'detail', 'urbanMobilityNetwork'),
      contribution('urban-network-summary', 'right-panel', 'panel', 'detail', 'urbanMobilityNetwork'),
      contribution('urban-network-legend', 'legend', 'legend', 'legend', 'urbanMobilityNetwork')
    ],
    interactions: [
      interaction('inspect-network', 'Inspect road segments, junctions, and connected components.', ['urbanMobilityMode'], ['selectedUrbanRoadSegment', 'selectedUrbanJunction', 'selectedUrbanLocation', 'selection'])
    ]
  })],
  ['UrbanRouteAndReachabilityAnalysisOperator', operatorManifest({
    context: mobilityClimateContext,
    processing: {
      processorId: 'UrbanRouteAndReachabilityAnalysisOperator.worker-routing',
      inputs: ['network', 'conditionState'],
      result: 'urbanRouteAndReachability'
    },
    contributions: [
      contribution('urban-route-layer', 'main-3d-scene', 'layer', 'state', 'urbanRoute'),
      contribution('urban-route-map', 'bottom-panel', 'topology-view', 'detail', 'urbanRoute'),
      contribution('urban-route-controls', 'right-panel', 'control', 'control', 'urbanRoute'),
      contribution('urban-route-summary', 'right-panel', 'panel', 'detail', 'urbanRoute'),
      contribution('urban-route-legend', 'legend', 'legend', 'legend', 'urbanRoute')
    ],
    interactions: [
      interaction('route-and-reachability', 'Select route endpoints and compare baseline with modeled-exposure-aware routing.', ['urbanRouteStart', 'urbanRouteEnd', 'urbanMobilityMode'], ['selectedUrbanRoute', 'urbanRouteStart', 'urbanRouteEnd', 'selection'])
    ]
  })],
  ['UrbanClimateProjectionAnalysisOperator', operatorManifest({
    context: mobilityClimateContext,
    processing: {
      processorId: 'UrbanClimateProjectionAnalysisOperator.model-case-comparison',
      inputs: ['projection'],
      result: 'urbanClimateProjectionView'
    },
    contributions: [
      contribution('urban-climate-layer', 'main-3d-scene', 'layer', 'state', 'urbanClimateProjection'),
      contribution('urban-climate-maps', 'bottom-panel', 'drawing', 'detail', 'urbanClimateProjection'),
      contribution('urban-climate-distribution', 'bottom-panel', 'chart', 'detail', 'urbanClimateProjection'),
      contribution('urban-climate-controls', 'right-panel', 'control', 'control', 'urbanClimateProjection'),
      contribution('urban-climate-detail', 'right-panel', 'panel', 'detail', 'urbanClimateProjection'),
      contribution('urban-climate-legend', 'legend', 'legend', 'legend', 'urbanClimateProjection')
    ],
    interactions: [
      interaction('compare-climate-cases', 'Compare URCLIM periods and urban-form cases without inventing scenarios.', ['urbanModelCase', 'activeUrbanClimateVariable'], ['selectedUrbanClimateCell', 'urbanModelCase', 'activeUrbanClimateVariable', 'selection'])
    ]
  })],
  ['WinterMobilityConditionAnalysisOperator', operatorManifest({
    context: mobilityClimateContext,
    processing: {
      processorId: 'WinterMobilityConditionAnalysisOperator.climate-to-network-association',
      inputs: ['network', 'projection'],
      result: 'NetworkConditionStateDataset',
      output: 'conditionState'
    },
    contributions: [
      contribution('winter-condition-layer', 'main-3d-scene', 'layer', 'state', 'networkConditionState'),
      contribution('winter-condition-distribution', 'bottom-panel', 'chart', 'detail', 'networkConditionState'),
      contribution('winter-condition-controls', 'right-panel', 'control', 'control', 'networkConditionState'),
      contribution('winter-condition-summary', 'right-panel', 'panel', 'detail', 'networkConditionState'),
      contribution('winter-condition-legend', 'legend', 'legend', 'legend', 'networkConditionState')
    ],
    interactions: [
      interaction('derive-network-condition', 'Map modeled winter exposure to road edges and publish a Dataset revision.', ['urbanModelCase', 'activeUrbanConditionMetric'], ['selectedUrbanRoadSegment', 'urbanModelCase', 'activeUrbanConditionMetric', 'selection'])
    ],
    dependencyExposure: { exposeWhenRootActive: false }
  })],
  ['UrbanMicroclimateSimulationExplorationOperator', operatorManifest({
    context: mobilityClimateContext,
    processing: {
      processorId: 'UrbanMicroclimateSimulationExplorationOperator.simulated-field-exploration',
      inputs: ['simulation'],
      result: 'urbanMicroclimateSimulationView'
    },
    contributions: [
      contribution('microclimate-layer', 'main-3d-scene', 'layer', 'state', 'urbanMicroclimateSimulation'),
      contribution('microclimate-timeline', 'bottom-panel', 'timeline', 'control', 'urbanMicroclimateSimulation'),
      contribution('microclimate-probe-chart', 'bottom-panel', 'chart', 'detail', 'urbanMicroclimateSimulation'),
      contribution('microclimate-controls', 'right-panel', 'control', 'control', 'urbanMicroclimateSimulation'),
      contribution('microclimate-detail', 'right-panel', 'panel', 'detail', 'urbanMicroclimateSimulation'),
      contribution('microclimate-legend', 'legend', 'legend', 'legend', 'urbanMicroclimateSimulation')
    ],
    interactions: [
      interaction('explore-microclimate-state', 'Explore model-generated surface and air fields across 23 timesteps.', ['microclimateVariable', 'microclimateTimestep', 'microclimateSupport'], ['selectedMicroclimateCell', 'microclimateVariable', 'microclimateTimestep', 'microclimateSupport', 'microclimateSlice', 'selection'])
    ]
  })]
]);
