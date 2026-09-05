# MineVis Urban runtime assets

This directory contains compact, browser-ready derivatives used by the three Urban transferability workspaces. Raw source files are intentionally excluded from the production bundle.

- The root files support Kalasatama building-energy analysis and were prepared from Helsinki CityGML, the Helsinki Energy and Climate Atlas, HEKA consumption data, and the published heating-demand estimate. Energy Atlas and HEKA resources are distributed under CC BY 4.0.
- `mobility/` represents the [City of Helsinki road map](https://hri.fi/data/en_GB/dataset/helsingin-liikennevaylat) as a semantic registry, graph, polyline geometry bundle, and road-to-climate association cache.
- `climate/` contains normalized fields from the [URCLIM Helsinki model results](https://hri.fi/data/en_GB/dataset/kaupunkisaamallin-tuloksia-lampomukavuudesta-ja-liukkaista-keleista-paakaupunkiseudulla).
- `microclimate/` contains timestep-indexed surface and air fields from the [Helsinki microclimate simulation demo](https://hri.fi/data/en_GB/dataset/helsingin-mikroilmaston-simulaatiodemo).

The accompanying manifest and quality JSON files record source counts, coordinate systems, units, missing-value semantics, model periods, and provenance. Derived values preserve missing support as missing rather than zero.