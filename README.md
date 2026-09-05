<p align="center">
  <img src="src/assets/MineVisLogo.png" width="88" alt="MineVis logo">
</p>

<h1 align="center">MineVis: A Configurable Visual Analytics Framework for Underground Mining</h1>

<p align="center">
  <a href="https://housz.github.io/MineVis/">Live Demo</a> ·
  <a href="docs/README.md">Developer Documentation</a>
</p>

## About MineVis

MineVis is a research prototype for configuring visual analytics applications for underground mining. It addresses settings in which spatial models, network structures, monitoring observations, geological information, and simulation states must be interpreted together rather than through isolated views.

The framework targets the **configurator**: an intermediate role between visualization developers and domain end users. Developers provide reusable data abstractions and visual-analytic capabilities; configurators assemble project-specific applications; end users work with task-oriented functions and coordinated visual contributions in runtime workspaces.

MineVis organizes this process through a Data-Operator-Module (D-O-M) architecture:

- **Data** transforms heterogeneous project sources into semantic Datasets with reusable domain meaning.
- **Operator** packages a visual-analytic capability, including its data requirements, parameters, visual contributions, interactions, and optional semantic outputs.
- **Module** organizes configured Operators into end-user-facing workspaces and coordinates their functions, context, and visual contributions.

## Run

MineVis requires a current Node.js LTS release, npm, and a WebGL-capable browser.

```bash
npm install
npm run dev
```

Open the URL printed by Vite to use the MineVis Editor. To create a static production build:

```bash
npm run build
```

## Built-in Demos

| Workspace | Demonstrated capabilities | Preset |
|---|---|---|
| Environmental Monitoring | Roadway scalar fields, sensor selection, and linked time-series comparison | `Environmental_Monitoring.json` |
| Ventilation Analysis | Network overview, airflow distribution, branch trends, and anomaly inspection | `Ventilation_Analysis.json` |
| Emergency Response | Water inrush, fire and smoke, personnel risk, and evacuation analysis | `Emergency_Response.json` |
| Geological Analysis | Geological overview, section analysis, borehole correlation, attribute distribution, and roadway-geology relationships | `Geological Analysis.json` |
| Urban Energy Analysis | Cross-domain transferability prototype for building energy mapping, measured-consumption trends, and heating-demand projections | `Urban_Energy_Analysis.json` |
| Urban Mobility and Climate Analysis | City-scale road topology, climate fields, winter-condition association, derived network state, and condition-aware routing | `Urban_Mobility_Climate_Analysis.json` |
| Urban Microclimate Simulation | Timestep exploration of simulated surface and air fields, including scalar variables and wind vectors | `Urban_Microclimate_Simulation.json` |

To explore a demo:

1. Select a preset from **Built-in graph** in the Editor.
2. Inspect or adjust its Data, Operator, and Module Nodes.
3. Select **Open Preview** to use the resulting visual analytics workspace.

| Power System Analysis | Graph/Registry/State transferability prototype with MATPOWER AC power flow, contingency scenarios, semantic output Dataset closure, and linked topology analysis | Power_System_Analysis.json |
The [live demo](https://housz.github.io/MineVis/) contains the same representative configurations and bundled demonstration data.

## Documentation

See the [Developer Documentation](docs/README.md) for the D-O-M extension model and concise guides to adding semantic data capabilities, Operators, and workspace behavior.

## Paper

*MineVis: A Configurable Visual Analytics Framework for Underground Mining*
