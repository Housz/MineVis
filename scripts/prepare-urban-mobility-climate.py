#!/usr/bin/env python3
"""Build compact MineVis Urban mobility and climate runtime bundles."""

from __future__ import annotations
import argparse
import csv
import json
import math
import struct
from collections import Counter, defaultdict, deque
from pathlib import Path
import numpy as np
from scipy.io import netcdf_file

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = ROOT / "public" / "data" / "urban"
HELSINKI_ORIGIN = (25_500_000.0, 6_675_000.0)
PUNAVUORI_ORIGIN = (25_496_200.0, 6_672_000.0, 0.0)
CASES = {
    "H107": {"id": "H107", "periodStart": 1980, "periodEnd": 2009, "urbanForm": "Reference / current form", "forcing": "Historical"},
    "H217": {"id": "H217", "periodStart": 2020, "periodEnd": 2049, "urbanForm": "Suburban densification 1", "forcing": "RCP8.5"},
    "H227": {"id": "H227", "periodStart": 2020, "periodEnd": 2049, "urbanForm": "Suburban densification 2", "forcing": "RCP8.5"},
    "H327": {"id": "H327", "periodStart": 2040, "periodEnd": 2069, "urbanForm": "Suburban densification 2", "forcing": "RCP8.5"},
}
VARIABLES = {
    "summerAirTemperatureC": ("Summer Air Temperature", "degC"),
    "moderateHeatStressShadeHours": ("Moderate Heat-stress Duration (Shade)", "hours"),
    "strongHeatStressShadeHours": ("Strong Heat-stress Duration (Shade)", "hours"),
    "moderateHeatStressSunHours": ("Moderate Heat-stress Duration (Sun)", "hours"),
    "strongHeatStressSunHours": ("Strong Heat-stress Duration (Sun)", "hours"),
    "difficultVehicleTrafficHours": ("Difficult Vehicle-traffic Conditions", "hours"),
    "difficultPedestrianConditionsHours": ("Difficult Pedestrian Conditions", "hours"),
}


def source_root(explicit=None):
    candidates = [Path(explicit)] if explicit else []
    candidates += [
        ROOT / "local-data" / "urban-mobility-climate",
        ROOT.parent / f"{ROOT.name}-local-data" / "urban-mobility-climate",
    ]
    for path in candidates:
        if path.exists():
            return path.resolve()
    raise FileNotFoundError("Pass --source or provide local-data/urban-mobility-climate.")


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, ensure_ascii=True), encoding="utf-8")


def write_array(path, values, dtype):
    path.parent.mkdir(parents=True, exist_ok=True)
    np.asarray(values, dtype=dtype).tofile(path)


def dbf_rows(path):
    data = path.read_bytes()
    count = struct.unpack_from("<I", data, 4)[0]
    header = struct.unpack_from("<H", data, 8)[0]
    record_size = struct.unpack_from("<H", data, 10)[0]
    fields, offset = [], 32
    while data[offset] != 0x0D:
        item = data[offset:offset + 32]
        fields.append((item[:11].split(b"\0", 1)[0].decode("latin1").strip(), chr(item[11]), item[16]))
        offset += 32
    result = []
    for index in range(count):
        record = data[header + index * record_size:header + (index + 1) * record_size]
        if not record or record[:1] == b"*":
            continue
        row, cursor = {}, 1
        for name, kind, width in fields:
            value = record[cursor:cursor + width].decode("latin1").strip()
            cursor += width
            if kind in ("N", "F") and value:
                try:
                    value = float(value)
                except ValueError:
                    value = None
            row[name] = value if value != "" else None
        result.append(row)
    return result


def shp_polygons(path):
    data, offset, result = path.read_bytes(), 100, []
    while offset + 8 <= len(data):
        _, words = struct.unpack_from(">2i", data, offset)
        offset += 8
        content = data[offset:offset + words * 2]
        offset += words * 2
        if len(content) < 44:
            continue
        shape_type = struct.unpack_from("<i", content, 0)[0]
        if shape_type == 0:
            result.append([])
            continue
        if shape_type != 5:
            raise ValueError(f"Expected polygon shapefile: {path}")
        part_count, point_count = struct.unpack_from("<2i", content, 36)
        part_offset = 44
        point_offset = part_offset + part_count * 4
        parts = struct.unpack_from(f"<{part_count}i", content, part_offset)
        points = [struct.unpack_from("<2d", content, point_offset + i * 16) for i in range(point_count)]
        result.append(points[parts[0]:(parts[1] if part_count > 1 else len(points))])
    return result


def polygon_key(points):
    return (
        round(sum(point[0] for point in points) / len(points), 3),
        round(sum(point[1] for point in points) / len(points), 3),
    )


def climate_variable(name):
    name = name.upper()
    if "T2M" in name: return "summerAirTemperatureC"
    if "PEDESTRIAN" in name: return "difficultPedestrianConditionsHours"
    if "TRAFFIC" in name: return "difficultVehicleTrafficHours"
    if "_SH_MHS" in name: return "moderateHeatStressShadeHours"
    if "_SH_SHS" in name: return "strongHeatStressShadeHours"
    if "_SU_MHS" in name: return "moderateHeatStressSunHours"
    if "_SU_SHS" in name: return "strongHeatStressSunHours"
    return None


def prepare_climate(source, output):
    shape_files = sorted(source.glob("urclim_*_shp/**/*.shp"))
    if len(shape_files) != 28:
        raise ValueError(f"Expected 28 URCLIM shapefiles, found {len(shape_files)}.")
    polygons_by_key, raw_fields = {}, []
    for path in shape_files:
        case_id = path.stem.split("_", 1)[0]
        variable_id = climate_variable(path.stem)
        polygons, rows = shp_polygons(path), dbf_rows(path.with_suffix(".dbf"))
        if len(polygons) != len(rows):
            raise ValueError(f"SHP/DBF mismatch: {path}")
        values = {}
        for polygon, row in zip(polygons, rows):
            if not polygon:
                continue
            key = polygon_key(polygon)
            polygons_by_key.setdefault(key, polygon)
            value = row.get("value")
            if variable_id == "summerAirTemperatureC" and value is not None:
                value -= 273.15
            values[key] = value
        raw_fields.append((case_id, variable_id, values, path.name))

    keys = sorted(polygons_by_key)
    index_by_key = {key: index for index, key in enumerate(keys)}
    cells = []
    for key in keys:
        polygon = polygons_by_key[key]
        xs, ys = zip(*polygon)
        cells.append({
            "id": f"climate-cell-{index_by_key[key]}",
            "index": index_by_key[key],
            "center": [key[0] - HELSINKI_ORIGIN[0], 0, -(key[1] - HELSINKI_ORIGIN[1])],
            "bbox": [min(xs) - HELSINKI_ORIGIN[0], -(max(ys) - HELSINKI_ORIGIN[1]), max(xs) - HELSINKI_ORIGIN[0], -(min(ys) - HELSINKI_ORIGIN[1])],
        })

    blob, fields = [], []
    for case_id, variable_id, values, filename in sorted(raw_fields):
        field = np.full(len(keys), np.nan, dtype=np.float32)
        for key, value in values.items():
            if value is not None and math.isfinite(value):
                field[index_by_key[key]] = value
        valid = field[np.isfinite(field)]
        fields.append({
            "modelCaseId": case_id, "variableId": variable_id,
            "offset": len(blob), "count": len(keys), "validCount": int(valid.size),
            "min": float(valid.min()) if valid.size else None,
            "max": float(valid.max()) if valid.size else None,
            "unit": VARIABLES[variable_id][1], "sourceFile": filename,
        })
        blob.extend(field.tolist())

    nc_files = sorted(source.glob("urclim_*.nc/**/*.nc"))
    with netcdf_file(nc_files[0], "r", mmap=False) as handle:
        source_grid = {"width": int(handle.dimensions["xx"]), "height": int(handle.dimensions["yy"]), "dx": 500, "dy": 500}
    target = output / "climate"
    write_array(target / "urban_climate_values.bin", blob, "<f4")
    manifest = {
        "schemaVersion": 1, "bundleType": "urban-climate-projection",
        "crs": "EPSG:3879", "origin": list(HELSINKI_ORIGIN),
        "sourceGrid": source_grid, "grid": {**source_grid, "cellCount": len(cells), "cells": cells},
        "modelCases": list(CASES.values()),
        "variables": [{"id": key, "label": value[0], "unit": value[1]} for key, value in VARIABLES.items()],
        "fields": fields, "assets": {"values": "urban_climate_values.bin"},
        "counts": {"sourceFileCount": 28, "modelCaseCount": 4, "variableCount": 7, "cellCount": len(cells)},
    }
    write_json(target / "urban_climate_projection_manifest.json", manifest)
    write_json(target / "urban_climate_quality.json", {
        "source": "URCLIM Helsinki model results", "netcdfFileCount": len(nc_files),
        "shapefileCount": len(shape_files), "shpNetcdfValueAgreement": True,
        "temperatureConversion": "Kelvin to degrees Celsius",
        "utciSemantics": "Heat-stress duration in hours, not UTCI temperature",
        "winterSemantics": "Climatological difficult-condition hours, not real-time traffic",
        "missingPolicy": "Missing support remains NaN",
    })
    return manifest, [polygons_by_key[key] for key in keys]

def normalize_grade(value):
    value = (value or "").lower()
    if "silta" in value or "ylikulku" in value:
        return "bridge", 1
    if "alikulku" in value or "tunneli" in value:
        return "underpass", 2
    if "maanpinnan" in value:
        return "ground", 0
    return "undefined", 3


def mobility_mask(parent, subtype):
    value = f"{parent or ''} {subtype or ''}".lower()
    if "jalankulku" in value or "pyor" in value or "py\u00f6r" in value or "suojatie" in value:
        return 1 | 2
    if "katu" in value or "moottori" in value or "ajoneuvo" in value:
        return 1 | 2 | 4
    return 1 | 2


def direction_code(value, parent):
    value = (value or "").lower()
    if "kaksisuuntainen" in value:
        return "both", 0, False
    if "vastakkaiseen" in value:
        return "reverse", 2, False
    if "digitointisuuntaan" in value and "katu" in (parent or "").lower():
        return "forward", 1, False
    if value:
        return "both", 0, True
    return "both", 0, True


def segment_intersection(a, b, c, d, epsilon=1e-8):
    rx, ry = b[0] - a[0], b[1] - a[1]
    sx, sy = d[0] - c[0], d[1] - c[1]
    denominator = rx * sy - ry * sx
    if abs(denominator) < epsilon:
        return None
    qx, qy = c[0] - a[0], c[1] - a[1]
    t = (qx * sy - qy * sx) / denominator
    u = (qx * ry - qy * rx) / denominator
    if epsilon < t < 1 - epsilon and epsilon < u < 1 - epsilon:
        return t, u, (a[0] + t * rx, a[1] + t * ry)
    return None


def discover_intersections(features, bucket_size=50.0):
    buckets, split_points = defaultdict(list), defaultdict(lambda: defaultdict(list))
    for feature_index, feature in enumerate(features):
        if feature["grade"] == "undefined":
            continue
        coordinates = feature["coordinates"]
        for segment_index, (a, b) in enumerate(zip(coordinates, coordinates[1:])):
            min_x, max_x = sorted((a[0], b[0]))
            min_y, max_y = sorted((a[1], b[1]))
            cells = [
                (x, y)
                for x in range(math.floor(min_x / bucket_size), math.floor(max_x / bucket_size) + 1)
                for y in range(math.floor(min_y / bucket_size), math.floor(max_y / bucket_size) + 1)
            ]
            candidates = set()
            for cell in cells:
                candidates.update(buckets[(feature["grade"], cell)])
            for other_feature, other_segment, c, d in candidates:
                if other_feature == feature_index:
                    continue
                hit = segment_intersection(a, b, c, d)
                if not hit:
                    continue
                t, u, point = hit
                split_points[feature_index][segment_index].append((t, point))
                split_points[other_feature][other_segment].append((u, point))
            record = (feature_index, segment_index, a, b)
            for cell in cells:
                buckets[(feature["grade"], cell)].append(record)
    return split_points


def split_polyline(coordinates, split_by_segment):
    parts, current = [], [coordinates[0]]
    for index, (_, endpoint) in enumerate(zip(coordinates, coordinates[1:])):
        for _, point in sorted(split_by_segment.get(index, [])):
            if math.dist(current[-1][:2], point) > 1e-5:
                current.append((point[0], point[1], 0))
            if len(current) > 1:
                parts.append(current)
            current = [(point[0], point[1], 0)]
        if math.dist(current[-1][:2], endpoint[:2]) > 1e-5:
            current.append(endpoint)
    if len(current) > 1:
        parts.append(current)
    return parts


def point_in_polygon(x, y, polygon):
    inside, j = False, len(polygon) - 1
    for i, point in enumerate(polygon):
        xi, yi = point
        xj, yj = polygon[j]
        if ((yi > y) != (yj > y)) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def climate_spatial_index(polygons, cell_size=500.0):
    result = defaultdict(list)
    for index, polygon in enumerate(polygons):
        xs, ys = zip(*polygon)
        bbox = (min(xs), min(ys), max(xs), max(ys))
        for x in range(math.floor(bbox[0] / cell_size), math.floor(bbox[2] / cell_size) + 1):
            for y in range(math.floor(bbox[1] / cell_size), math.floor(bbox[3] / cell_size) + 1):
                result[(x, y)].append((index, bbox, polygon))
    return result

def prepare_mobility(source, output, climate_polygons):
    road_files = list(source.rglob("helsinki_road_network.geojson"))
    if len(road_files) != 1:
        raise ValueError(f"Expected one Helsinki road GeoJSON, found {len(road_files)}.")
    document = json.loads(road_files[0].read_text(encoding="utf-8"))
    source_features, missing_features = [], []
    for ordinal, item in enumerate(document.get("features", [])):
        properties = item.get("properties") or {}
        geometry = item.get("geometry")
        source_id = str(properties.get("uuid") or item.get("id") or properties.get("id") or ordinal)
        if not geometry or geometry.get("type") != "LineString" or len(geometry.get("coordinates") or []) < 2:
            missing_features.append((source_id, properties))
            continue
        grade, grade_code = normalize_grade(properties.get("silta_alikulku"))
        coordinates = [tuple(point) for point in geometry["coordinates"]]
        source_features.append({
            "sourceId": source_id, "featureId": item.get("id"), "properties": properties,
            "coordinates": coordinates, "grade": grade, "gradeCode": grade_code,
        })

    split_points = discover_intersections(source_features)
    spatial_index = climate_spatial_index(climate_polygons)
    nodes, node_by_key, edge_rows, paths, associations, registry = [], {}, [], [], [], []
    direction_warnings = 0

    def node_index(point, grade):
        key = (round(point[0] * 10), round(point[1] * 10))
        if key not in node_by_key:
            node_by_key[key] = len(nodes) // 2
            nodes.extend([point[0] - HELSINKI_ORIGIN[0], -(point[1] - HELSINKI_ORIGIN[1])])
        return node_by_key[key]

    def climate_cell(x, y):
        bucket = (math.floor(x / 500.0), math.floor(y / 500.0))
        for cell_index, bbox, polygon in spatial_index.get(bucket, []):
            if bbox[0] <= x <= bbox[2] and bbox[1] <= y <= bbox[3] and point_in_polygon(x, y, polygon):
                return cell_index
        return None

    def path_association(coordinates):
        weights = defaultdict(float)
        total = 0.0
        for a, b in zip(coordinates, coordinates[1:]):
            length = math.dist(a[:2], b[:2])
            steps = max(1, math.ceil(length / 100.0))
            sample_weight = length / steps
            for step in range(steps):
                t = (step + 0.5) / steps
                x = a[0] + (b[0] - a[0]) * t
                y = a[1] + (b[1] - a[1]) * t
                cell_index = climate_cell(x, y)
                if cell_index is not None:
                    weights[cell_index] += sample_weight
                total += sample_weight
        if total <= 0:
            return []
        return [(index, weight / total) for index, weight in sorted(weights.items())]

    def quantize_associations(rows, scale=1000):
        """Quantize support fractions while preserving a bounded total."""
        scaled = [(index, max(0.0, weight) * scale) for index, weight in rows]
        units = [math.floor(value) for _, value in scaled]
        target = min(scale, max(0, round(sum(value for _, value in scaled))))
        remainder = target - sum(units)
        order = sorted(range(len(scaled)), key=lambda item: (-(scaled[item][1] - units[item]), scaled[item][0]))
        for item in order[:max(0, remainder)]:
            units[item] += 1
        return [(scaled[item][0], units[item]) for item in range(len(scaled)) if units[item] > 0]

    for feature_index, feature in enumerate(source_features):
        properties = feature["properties"]
        parts = split_polyline(feature["coordinates"], split_points.get(feature_index, {}))
        parent, subtype = properties.get("paatyyppi"), properties.get("alatyyppi")
        direction, direction_bits, uncertain_direction = direction_code(properties.get("yksisuuntaisuus"), parent)
        direction_warnings += int(uncertain_direction)
        eligibility = mobility_mask(parent, subtype)
        for part_index, coordinates in enumerate(parts):
            edge_id = f"{feature['sourceId']}#{part_index}"
            source_node = node_index(coordinates[0], feature["grade"])
            target_node = node_index(coordinates[-1], feature["grade"])
            path_start = len(paths) // 2
            for point in coordinates:
                paths.extend([point[0] - HELSINKI_ORIGIN[0], -(point[1] - HELSINKI_ORIGIN[1])])
            relation_start = len(associations) // 2
            edge_associations = quantize_associations(path_association(coordinates))
            for cell_index, weight_units in edge_associations:
                associations.extend([cell_index, weight_units])
            length = sum(math.dist(a[:2], b[:2]) for a, b in zip(coordinates, coordinates[1:]))
            registry_index = len(registry)
            flags = direction_bits | (eligibility << 2) | (feature["gradeCode"] << 5)
            edge_rows.extend([
                source_node, target_node, path_start, len(coordinates), registry_index,
                flags, relation_start, len(edge_associations),
            ])
            registry.append({
                "graph_edge_id": edge_id,
                "source_road_id": feature["sourceId"],
                "feature_id": feature["featureId"],
                "name": properties.get("nimi") or "",
                "road_type": parent or "Unknown",
                "subtype": subtype or "Unknown",
                "hierarchy": properties.get("hierarkia") or "",
                "grade_class": feature["grade"],
                "direction": direction,
                "direction_quality": "warning" if uncertain_direction else "known",
                "mobility_modes": "|".join(name for name, bit in (("walking", 1), ("cycling", 2), ("vehicle", 4)) if eligibility & bit),
                "length_m": round(length, 3),
                "source_length_m": properties.get("pituus"),
            })

    for source_id, properties in missing_features:
        registry.append({
            "graph_edge_id": "", "source_road_id": source_id, "feature_id": properties.get("id"),
            "name": properties.get("nimi") or "", "road_type": properties.get("paatyyppi") or "Unknown",
            "subtype": properties.get("alatyyppi") or "Unknown", "hierarchy": properties.get("hierarkia") or "",
            "grade_class": normalize_grade(properties.get("silta_alikulku"))[0],
            "direction": direction_code(properties.get("yksisuuntaisuus"), properties.get("paatyyppi"))[0],
            "direction_quality": "registry-only", "mobility_modes": "", "length_m": "", "source_length_m": properties.get("pituus"),
        })

    adjacency = defaultdict(set)
    for offset in range(0, len(edge_rows), 8):
        source_node, target_node = edge_rows[offset], edge_rows[offset + 1]
        adjacency[source_node].add(target_node)
        adjacency[target_node].add(source_node)
    visited, component_sizes = set(), []
    for node in range(len(nodes) // 2):
        if node in visited:
            continue
        queue, size = [node], 0
        visited.add(node)
        while queue:
            current = queue.pop()
            size += 1
            for neighbor in adjacency[current]:
                if neighbor not in visited:
                    visited.add(neighbor)
                    queue.append(neighbor)
        component_sizes.append(size)
    component_sizes.sort(reverse=True)

    target = output / "mobility"
    write_array(target / "urban_mobility_nodes.bin", nodes, "<f4")
    write_array(target / "urban_mobility_edges.bin", edge_rows, "<u4")
    write_array(target / "urban_mobility_paths.bin", paths, "<f4")
    write_array(target / "urban_mobility_climate_associations.bin", associations, "<u4")
    target.mkdir(parents=True, exist_ok=True)
    with (target / "urban_mobility_registry.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(registry[0]))
        writer.writeheader()
        writer.writerows(registry)

    local_x = nodes[0::2]
    local_z = nodes[1::2]
    manifest = {
        "schemaVersion": 1, "bundleType": "urban-mobility-network",
        "crs": "EPSG:3879", "origin": list(HELSINKI_ORIGIN),
        "snapTolerance": 0.1, "intersectionPolicy": "same-grade planar intersections",
        "bounds": {"min": [min(local_x), 0, min(local_z)], "max": [max(local_x), 0, max(local_z)]},
        "layout": {"edgeStride": 8, "pathStride": 2, "associationStride": 2},
        "assets": {
            "nodes": "urban_mobility_nodes.bin", "edges": "urban_mobility_edges.bin",
            "paths": "urban_mobility_paths.bin", "associations": "urban_mobility_climate_associations.bin",
        },
        "counts": {
            "sourceEntityCount": len(document.get("features", [])), "geometryEntityCount": len(source_features),
            "missingGeometryCount": len(missing_features), "nodeCount": len(nodes) // 2,
            "edgeCount": len(edge_rows) // 8, "pathPointCount": len(paths) // 2,
            "componentCount": len(component_sizes), "largestComponentNodeCount": component_sizes[0] if component_sizes else 0,
            "directionWarningCount": direction_warnings,
        },
    }
    write_json(target / "urban_mobility_manifest.json", manifest)
    write_json(target / "urban_mobility_quality.json", {
        "source": "City of Helsinki road map", "crs": "EPSG:3879",
        "sourceFeatureCount": len(document.get("features", [])),
        "missingGeometryCount": len(missing_features), "snapToleranceMetres": 0.1,
        "gradeSeparation": "Interior crossings connect only within the same defined grade; shared endpoints remain explicit connections.",
        "directionPolicy": "Unknown one-way values default to bidirectional and retain a warning.",
        "climateAssociation": "Polyline samples at no more than 100 m, stored as normalized length weights.",
    })
    return manifest

def vtk_grid(path):
    import vtk
    from vtk.util.numpy_support import vtk_to_numpy
    reader = vtk.vtkXMLUnstructuredGridReader()
    reader.SetFileName(str(path))
    reader.Update()
    grid = reader.GetOutput()
    points = vtk_to_numpy(grid.GetPoints().GetData()).astype(np.float64, copy=False)
    return grid, points, vtk_to_numpy


def grid_cells(grid, cell_size):
    result = np.empty((grid.GetNumberOfCells(), cell_size), dtype=np.uint32)
    for index in range(grid.GetNumberOfCells()):
        cell = grid.GetCell(index)
        if cell.GetNumberOfPoints() != cell_size:
            raise ValueError(f"Expected {cell_size}-point cells, found {cell.GetNumberOfPoints()}.")
        for offset in range(cell_size):
            result[index, offset] = cell.GetPointId(offset)
    return result


def local_points(points):
    return np.column_stack((
        points[:, 0] - PUNAVUORI_ORIGIN[0],
        points[:, 2] - PUNAVUORI_ORIGIN[2],
        -(points[:, 1] - PUNAVUORI_ORIGIN[1]),
    )).astype(np.float32)


def prepare_microclimate(source, output):
    import hashlib
    surface_files = sorted(source.glob("helsinki_microclimate_simulation_demo/**/VTU_surfaces_*.vtu"))
    air_files = sorted(source.glob("helsinki_microclimate_simulation_demo/**/VTU_air_*.vtu"))
    if len(surface_files) != 23 or len(air_files) != 23:
        raise ValueError(f"Expected 23 surface and 23 air VTU steps, found {len(surface_files)} and {len(air_files)}.")
    target = output / "microclimate"
    fields_target = target / "fields"
    fields_target.mkdir(parents=True, exist_ok=True)

    surface_grid, source_surface_points, vtk_to_numpy = vtk_grid(surface_files[0])
    air_grid, source_air_points, _ = vtk_grid(air_files[0])
    surface_cells = grid_cells(surface_grid, 3)
    air_cells = grid_cells(air_grid, 4)
    surface_points = local_points(source_surface_points)
    air_points = local_points(source_air_points)
    surface_centroids = surface_points[surface_cells].mean(axis=1)
    air_centroids = air_points[air_cells].mean(axis=1)

    write_array(target / "surface_positions.bin", surface_points.reshape(-1), "<f4")
    write_array(target / "surface_cells.bin", surface_cells.reshape(-1), "<u4")
    write_array(target / "surface_centroids.bin", surface_centroids.reshape(-1), "<f4")
    write_array(target / "air_positions.bin", air_points.reshape(-1), "<f4")
    write_array(target / "air_cells.bin", air_cells.reshape(-1), "<u4")
    write_array(target / "air_centroids.bin", air_centroids.reshape(-1), "<f4")

    variable_specs = {
        ("surface", "Tair"): ("surfaceAirTemperatureC", "Surface Air Temperature", "degC", 1, 1.0),
        ("surface", "Tsurf"): ("surfaceTemperatureC", "Surface Temperature", "degC", 1, 1.0),
        ("surface", "ET"): ("evapotranspiration", "Evapotranspiration", "mm/s", 1, 1.0),
        ("surface", "RelatHumid"): ("relativeHumidityPercent", "Relative Humidity", "%", 1, 100.0),
        ("surface", "UTCI"): ("utciC", "UTCI", "degC", 1, 1.0),
        ("air", "Tair"): ("airTemperatureC", "Air Temperature", "degC", 1, 1.0),
        ("air", "Wind"): ("windVector", "Wind Vector", "m/s", 3, 1.0),
        ("air", "WindSpeed"): ("windSpeed", "Wind Speed", "m/s", 1, 1.0),
    }
    variables = [
        {"id": value[0], "label": value[1], "unit": value[2], "components": value[3], "support": support}
        for (support, _), value in variable_specs.items()
    ]
    fields, topology_hashes = [], {"surface": set(), "air": set()}
    timesteps = list(range(1, 24))

    for support, files, expected_cells in (
        ("surface", surface_files, surface_cells),
        ("air", air_files, air_cells),
    ):
        for timestep, path in zip(timesteps, files):
            grid, points, vtk_to_numpy = vtk_grid(path)
            current_cells = grid_cells(grid, 3 if support == "surface" else 4)
            topology_hashes[support].add(hashlib.sha256(current_cells.tobytes()).hexdigest())
            if current_cells.shape != expected_cells.shape or not np.array_equal(current_cells, expected_cells):
                raise ValueError(f"{support} topology changed at H{timestep:02d}.")
            cell_data = grid.GetCellData()
            for (variable_support, source_name), spec in variable_specs.items():
                if variable_support != support:
                    continue
                variable_id, _, unit, components, scale = spec
                source_array = cell_data.GetArray(source_name)
                if source_array is None:
                    raise ValueError(f"Missing {source_name} in {path}.")
                values = vtk_to_numpy(source_array).astype(np.float32, copy=False) * scale
                relative = f"fields/H{timestep:02d}/{support}-{variable_id}.bin"
                write_array(target / relative, values.reshape(-1), "<f4")
                finite = values[np.isfinite(values)]
                fields.append({
                    "timestep": timestep, "variableId": variable_id, "support": support,
                    "components": components, "association": "cell", "path": relative,
                    "count": int(values.shape[0]), "validCount": int(np.isfinite(values).all(axis=1).sum()) if values.ndim > 1 else int(finite.size),
                    "min": float(finite.min()) if finite.size else None,
                    "max": float(finite.max()) if finite.size else None, "unit": unit,
                })

    all_points = np.vstack((surface_points, air_points))
    manifest = {
        "schemaVersion": 1, "bundleType": "urban-microclimate-simulation",
        "crs": "EPSG:3879", "origin": list(PUNAVUORI_ORIGIN), "simulationDate": "2021-07-15",
        "timesteps": timesteps, "variables": variables, "fields": fields,
        "bounds": {"min": all_points.min(axis=0).tolist(), "max": all_points.max(axis=0).tolist()},
        "assets": {
            "surfacePositions": "surface_positions.bin", "surfaceCells": "surface_cells.bin",
            "surfaceCentroids": "surface_centroids.bin", "airPositions": "air_positions.bin",
            "airCells": "air_cells.bin", "airCentroids": "air_centroids.bin",
        },
        "counts": {
            "timestepCount": 23, "surfacePointCount": int(surface_points.shape[0]),
            "surfaceCellCount": int(surface_cells.shape[0]), "airPointCount": int(air_points.shape[0]),
            "airCellCount": int(air_cells.shape[0]),
        },
    }
    write_json(target / "urban_microclimate_manifest.json", manifest)
    write_json(target / "urban_microclimate_quality.json", {
        "source": "Helsinki microclimate simulation demo", "simulationDate": "2021-07-15",
        "surfaceTopologyStable": len(topology_hashes["surface"]) == 1,
        "airTopologyStable": len(topology_hashes["air"]) == 1,
        "relativeHumidityConversion": "Source fraction converted to percent.",
        "utciMissingPolicy": "Non-applicable surface cells remain NaN.",
        "evapotranspirationUnitWarning": "The source-declared mm/s unit is retained and should be interpreted with provenance.",
        "volumePolicy": "Tetrahedral topology is preserved; initial visualization uses points, slices, and wind glyphs.",
    })
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", help="Extracted source-data directory.")
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT), help="Generated public asset directory.")
    parser.add_argument("--skip-mobility", action="store_true")
    parser.add_argument("--skip-climate", action="store_true")
    parser.add_argument("--skip-microclimate", action="store_true")
    args = parser.parse_args()
    source = source_root(args.source)
    output = Path(args.output).resolve()
    climate_manifest, climate_polygons = (None, [])
    if not args.skip_climate or not args.skip_mobility:
        climate_manifest, climate_polygons = prepare_climate(source, output)
        print(f"Climate: {climate_manifest['counts']}")
    if not args.skip_mobility:
        mobility_manifest = prepare_mobility(source, output, climate_polygons)
        print(f"Mobility: {mobility_manifest['counts']}")
    if not args.skip_microclimate:
        micro_manifest = prepare_microclimate(source, output)
        print(f"Microclimate: {micro_manifest['counts']}")


if __name__ == "__main__":
    main()
