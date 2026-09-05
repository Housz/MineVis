#!/usr/bin/env python3
"""Prepare compact Kalasatama urban-energy assets for MineVis.

Raw GML/XLSX sources never enter the browser runtime. This deterministic
preprocessor writes a simplified, feature-indexed GLB plus analysis CSV files.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import struct
import sys
from array import array
from collections import Counter
from pathlib import Path

from lxml import etree
from openpyxl import load_workbook

NS = {
    "bldg": "http://www.opengis.net/citygml/building/2.0",
    "gml": "http://www.opengis.net/gml",
    "gen": "http://www.opengis.net/citygml/generics/2.0",
}
GML_ID = f"{{{NS['gml']}}}id"
MEASURED_YEARS = (2015, 2016, 2017, 2018)
PROJECTION_YEARS = (2020, 2025, 2030, 2035, 2040, 2045, 2050)
MONTHS = (
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
)


def clean(value):
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        if not value or value.lower() in {"none", "null", "nan", "#n/a", "#value!"}:
            return None
    return value


def as_text(value):
    value = clean(value)
    if value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def as_number(value):
    value = clean(value)
    if value is None:
        return None
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def normalize_uuid(value):
    value = as_text(value)
    if not value:
        return None
    value = value.strip().lower().strip("{}")
    for prefix in ("bid_", "uuid_"):
        if value.startswith(prefix):
            value = value[len(prefix):]
    return value


def building_id_from_uuid(value):
    value = normalize_uuid(value)
    return f"BID_{value}" if value else None


def direct_attributes(element):
    result = {}
    for child in element:
        if not etree.QName(child).localname.endswith("Attribute"):
            continue
        value = child.find("./gen:value", NS)
        if child.get("name") and value is not None:
            result[child.get("name")] = clean(value.text)
    return result


def points_from_pos_list(node):
    tokens = (node.text or "").split()
    dimension = int(node.get("srsDimension") or 3)
    if dimension < 3 or len(tokens) < 9 or len(tokens) % dimension:
        return []
    values = [float(value) for value in tokens]
    points = [(values[i], values[i + 1], values[i + 2]) for i in range(0, len(values), dimension)]
    if len(points) > 2 and all(abs(points[0][axis] - points[-1][axis]) < 1e-8 for axis in range(3)):
        points.pop()
    compact = []
    for point in points:
        if not compact or any(abs(point[axis] - compact[-1][axis]) > 1e-8 for axis in range(3)):
            compact.append(point)
    return compact if len(compact) >= 3 else []


def polygons_from(root):
    if root is None:
        return []
    return [
        points
        for node in root.findall(".//gml:posList", NS)
        if (points := points_from_pos_list(node))
    ]


def project_polygon(points):
    nx = ny = nz = 0.0
    for index, point in enumerate(points):
        following = points[(index + 1) % len(points)]
        nx += (point[1] - following[1]) * (point[2] + following[2])
        ny += (point[2] - following[2]) * (point[0] + following[0])
        nz += (point[0] - following[0]) * (point[1] + following[1])
    drop = max(range(3), key=lambda axis: abs((nx, ny, nz)[axis]))
    return (
        [(point[1], point[2]) for point in points] if drop == 0 else
        [(point[0], point[2]) for point in points] if drop == 1 else
        [(point[0], point[1]) for point in points]
    )


def signed_area(points):
    return sum(
        points[i][0] * points[(i + 1) % len(points)][1]
        - points[(i + 1) % len(points)][0] * points[i][1]
        for i in range(len(points))
    ) / 2


def point_in_triangle(point, a, b, c, epsilon=1e-10):
    def cross(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    values = (cross(a, b, point), cross(b, c, point), cross(c, a, point))
    return not (any(value < -epsilon for value in values) and any(value > epsilon for value in values))


def triangulate(points):
    if len(points) == 3:
        return [(0, 1, 2)]
    projected = project_polygon(points)
    orientation = 1 if signed_area(projected) >= 0 else -1
    remaining = list(range(len(points)))
    triangles = []
    guard = len(points) * len(points)
    while len(remaining) > 3 and guard:
        guard -= 1
        found = False
        for offset, current in enumerate(remaining):
            previous = remaining[offset - 1]
            following = remaining[(offset + 1) % len(remaining)]
            a, b, c = projected[previous], projected[current], projected[following]
            cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
            if orientation * cross <= 1e-10:
                continue
            if any(
                point_in_triangle(projected[index], a, b, c)
                for index in remaining
                if index not in {previous, current, following}
            ):
                continue
            triangles.append((previous, current, following))
            remaining.pop(offset)
            found = True
            break
        if not found:
            break
    if len(remaining) == 3:
        triangles.append(tuple(remaining))
    return triangles if len(triangles) == len(points) - 2 else [
        (0, index, index + 1) for index in range(1, len(points) - 1)
    ]


def parse_citygml(path):
    buildings = {}
    element_count = duplicate_count = 0
    context = etree.iterparse(
        str(path), events=("end",), tag=f"{{{NS['bldg']}}}Building", huge_tree=True
    )
    for _, element in context:
        element_count += 1
        building_id = element.get(GML_ID)
        if not building_id:
            element.clear()
            continue
        attributes = direct_attributes(element)
        polygons = polygons_from(element.find("./bldg:lod1Solid", NS))
        lod, priority = "LoD1", 2
        if not polygons:
            polygons = polygons_from(element.find("./bldg:lod2Solid", NS))
            lod, priority = "LoD2", 1
        if not polygons:
            polygons = polygons_from(element)
            lod, priority = "LoD2-surfaces", 1
        external_name = element.findtext("./externalReference/externalObject/name")
        if building_id in buildings:
            duplicate_count += 1
            record = buildings[building_id]
            if priority > record["priority"]:
                record.update(polygons=polygons, lod=lod, priority=priority)
            elif priority == record["priority"]:
                record["polygons"].extend(polygons)
            record["attributes"].update({key: value for key, value in attributes.items() if value is not None})
        else:
            buildings[building_id] = {
                "building_id": building_id,
                "attributes": attributes,
                "external_name": clean(external_name),
                "polygons": polygons,
                "lod": lod,
                "priority": priority,
            }
        parent = element.getparent()
        element.clear()
        while element.getprevious() is not None:
            del parent[0]
    return buildings, {
        "buildingElementCount": element_count,
        "duplicateBuildingIdCount": duplicate_count,
    }


def workbook_rows(path, sheet_name=None):
    workbook = load_workbook(path, read_only=True, data_only=True)
    sheet = workbook[sheet_name] if sheet_name else workbook[workbook.sheetnames[0]]
    iterator = sheet.iter_rows(values_only=True)
    headers = [str(value).strip() if value is not None else "" for value in next(iterator)]
    for values in iterator:
        yield {headers[index]: values[index] for index in range(min(len(headers), len(values)))}
    workbook.close()


def face_normal(a, b, c):
    u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
    v = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
    normal = (
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
    )
    length = math.sqrt(sum(value * value for value in normal))
    return tuple(value / length for value in normal) if length > 1e-12 else (0.0, 1.0, 0.0)


def padded(data, byte=0):
    return data + bytes([byte]) * ((-len(data)) % 4)


def write_glb(path, positions, normals, feature_ids, extras):
    position_bytes = padded(positions.tobytes())
    normal_offset = len(position_bytes)
    normal_bytes = padded(normals.tobytes())
    feature_offset = normal_offset + len(normal_bytes)
    feature_bytes = padded(feature_ids.tobytes())
    binary = position_bytes + normal_bytes + feature_bytes
    xs, ys, zs = positions[0::3], positions[1::3], positions[2::3]
    document = {
        "asset": {"version": "2.0", "generator": "MineVis prepare-urban-data", "extras": extras},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "Kalasatama Buildings"}],
        "meshes": [{"name": "Urban Buildings", "primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1, "_FEATURE_ID_0": 2},
            "material": 0,
            "mode": 4,
        }]}],
        "materials": [{"name": "Urban Building Base", "doubleSided": True, "pbrMetallicRoughness": {
            "baseColorFactor": [0.55, 0.62, 0.70, 1], "metallicFactor": 0, "roughnessFactor": 0.9
        }}],
        "buffers": [{"byteLength": len(binary)}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": len(position_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": normal_offset, "byteLength": len(normal_bytes), "target": 34962},
            {"buffer": 0, "byteOffset": feature_offset, "byteLength": len(feature_bytes), "target": 34962},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(positions) // 3, "type": "VEC3",
             "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
            {"bufferView": 1, "componentType": 5126, "count": len(normals) // 3, "type": "VEC3"},
            {"bufferView": 2, "componentType": 5123, "count": len(feature_ids), "type": "SCALAR",
             "min": [0], "max": [max(feature_ids)]},
        ],
    }
    json_bytes = padded(json.dumps(document, separators=(",", ":")).encode("utf-8"), 32)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with path.open("wb") as handle:
        handle.write(struct.pack("<4sII", b"glTF", 2, total))
        handle.write(struct.pack("<I4s", len(json_bytes), b"JSON"))
        handle.write(json_bytes)
        handle.write(struct.pack("<I4s", len(binary), b"BIN\x00"))
        handle.write(binary)


def csv_value(value):
    if value is None:
        return ""
    if isinstance(value, float):
        return format(value, ".8g")
    return value


def write_csv(path, fields, rows):
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({key: csv_value(row.get(key)) for key in fields})


def prepare(source_dir, output_dir):
    paths = {
        "gml": source_dir / "Helsinki3D_CityGML_Kalasatama_20190326.gml",
        "atlas": source_dir / "energy_atlas_buildings_2017.xlsx",
        "measured": source_dir / "heka_consumption_2015_2018.xlsx",
        "projection": source_dir / "heating_estimate_2020_2050.xlsx",
    }
    missing = [str(path) for path in paths.values() if not path.exists()]
    if missing:
        raise FileNotFoundError("Missing Urban source files:\n" + "\n".join(missing))
    output_dir.mkdir(parents=True, exist_ok=True)

    print("Parsing CityGML...", flush=True)
    buildings, gml_quality = parse_citygml(paths["gml"])
    building_ids = set(buildings)
    all_points = [
        point for record in buildings.values()
        for polygon in record["polygons"] for point in polygon
    ]
    if not all_points:
        raise RuntimeError("CityGML extraction produced no geometry.")
    raw_min = [min(point[axis] for point in all_points) for axis in range(3)]
    raw_max = [max(point[axis] for point in all_points) for axis in range(3)]
    origin = ((raw_min[0] + raw_max[0]) / 2, (raw_min[1] + raw_max[1]) / 2, raw_min[2])

    print("Joining Energy Atlas...", flush=True)
    atlas_by_id = {}
    for row in workbook_rows(paths["atlas"]):
        building_id = building_id_from_uuid(row.get("UUID"))
        if building_id in building_ids:
            atlas_by_id[building_id] = row

    ordered_ids = sorted(building_ids)
    feature_index = {building_id: index for index, building_id in enumerate(ordered_ids)}
    positions, normals, features = array("f"), array("f"), array("H")
    geometry_stats = {}
    for building_id in ordered_ids:
        record = buildings[building_id]
        local_points, triangle_count = [], 0
        for polygon in record["polygons"]:
            local = [(p[0] - origin[0], p[2] - origin[2], -(p[1] - origin[1])) for p in polygon]
            local_points.extend(local)
            for triangle in triangulate(local):
                a, b, c = (local[index] for index in triangle)
                normal = face_normal(a, b, c)
                for point in (a, b, c):
                    positions.extend(point)
                    normals.extend(normal)
                    features.append(feature_index[building_id])
                triangle_count += 1
        if local_points:
            minimum = [min(point[axis] for point in local_points) for axis in range(3)]
            maximum = [max(point[axis] for point in local_points) for axis in range(3)]
            anchor = [(minimum[axis] + maximum[axis]) / 2 for axis in range(3)]
        else:
            minimum = maximum = anchor = [None, None, None]
        geometry_stats[building_id] = {
            "minimum": minimum, "maximum": maximum, "anchor": anchor, "triangles": triangle_count
        }
    write_glb(output_dir / "urban_buildings.glb", positions, normals, features, {
        "crs": "EPSG:3879",
        "origin": {"easting": origin[0], "northing": origin[1], "elevation": origin[2]},
        "featureCount": len(ordered_ids),
    })

    registry_rows, profile_rows = [], []
    for building_id in ordered_ids:
        record, atlas = buildings[building_id], atlas_by_id.get(building_id, {})
        geometry, attrs = geometry_stats[building_id], record["attributes"]
        year = as_number(atlas.get("valmistumisvuosi") or atlas.get("Valmistunut"))
        registry_rows.append({
            "building_id": building_id,
            "feature_index": feature_index[building_id],
            "city_object_uuid": normalize_uuid(atlas.get("UUID") or attrs.get("UUID") or record["external_name"]),
            "persistent_building_id": as_text(atlas.get("VTJ_PRT")),
            "ratu_id": as_text(atlas.get("RATU")),
            "address": as_text(atlas.get("katuosoite") or atlas.get("energiatod_katuosoite")),
            "building_use": as_text(atlas.get("kayttotarkoitus1") or atlas.get("kayttotarkoitus")),
            "construction_year": int(year) if year is not None else None,
            "floor_count": as_number(atlas.get("Kerroksia")),
            "gross_area_m2": as_number(atlas.get("Kokonaisala")),
            "volume_m3": as_number(atlas.get("Tilavuus")),
            "ground_level": as_number(attrs.get("GroundLevel") or atlas.get("GroundLevel")),
            "geometry_lod": record["lod"],
            "triangle_count": geometry["triangles"],
            **{f"anchor_{axis}": geometry["anchor"][index] for index, axis in enumerate("xyz")},
            **{f"min_{axis}": geometry["minimum"][index] for index, axis in enumerate("xyz")},
            **{f"max_{axis}": geometry["maximum"][index] for index, axis in enumerate("xyz")},
            "energy_atlas_matched": bool(atlas),
        })
        if atlas:
            keywords = sorted({
                str(value).strip() for key, value in atlas.items()
                if key.startswith("korjaus_hakusana") and clean(value) is not None
            })
            profile_rows.append({
                "building_id": building_id,
                "energy_source": as_text(atlas.get("energialahde")),
                "heating_method": as_text(atlas.get("lammitystapa")),
                "energy_efficiency_class": as_text(atlas.get("energiatehokkuusluokka")),
                "energy_efficiency_number": as_number(atlas.get("energiatehokkuusluku")),
                "energy_certificate_class": as_text(atlas.get("energiatod_luokka")),
                "energy_certificate_number": as_number(atlas.get("energiatod_luku")),
                "energy_certificate_valid_until": as_text(atlas.get("energiatod_viimeinen_voimassaolopaiva")),
                "heating_system_description": as_text(atlas.get("energiatod_lammitysjarjestelman_kuvaus")),
                "ventilation_system_description": as_text(atlas.get("energiatod_ilmanvaihtojarjestelman_kuvaus")),
                "renovation_keywords": " | ".join(keywords),
                "window_replacement": as_text(atlas.get("korjaus_ikkunoiden_uusiminen")),
                "heat_recovery_upgrade": as_text(atlas.get("korjaus_ilmastoinnin_lammontalteenotto")),
                "wall_insulation_upgrade": as_text(atlas.get("korjaus_ulkoseinien_lisalammoneristys")),
                "roof_insulation_upgrade": as_text(atlas.get("korjaus_ylapohjan_lisalammoneristys")),
                "source": "Helsinki Energy and Climate Atlas 2017",
            })

    print("Preparing measured consumption...", flush=True)
    measured_rows, measured_ids = [], set()
    for row in workbook_rows(paths["measured"], "HEKA_Bldgs"):
        building_id = as_text(row.get("gml_id"))
        if building_id not in building_ids:
            continue
        measured_ids.add(building_id)
        for year in MEASURED_YEARS:
            measured_rows.append({
                "building_id": building_id,
                "year": year,
                "district_heating_mwh": as_number(row.get(f"district_heating_MWh_{year}")),
                "electricity_kwh": as_number(row.get(f"electricity_kWh_{year}")),
                "cold_water_m3": as_number(row.get(f"cold_water_m3_{year}")),
                "quality_status": "measured-or-allocated",
                "source": "HEKA building consumption 2015-2018",
            })

    print("Preparing heating projection...", flush=True)
    projection_rows, projection_ids, positive_ids, zero_ids = [], set(), set(), set()
    for row in workbook_rows(paths["projection"], "data"):
        building_id = as_text(row.get("gmlid"))
        if building_id not in building_ids:
            continue
        projection_ids.add(building_id)
        annual_values = []
        for year in PROJECTION_YEARS:
            prefix = "SQ" if year == 2020 else "CC"
            annual = as_number(row.get(f"{prefix}_{year}_Total_Yearly_Heat_DHW_demand"))
            annual_values.append(annual)
            projection_rows.append({
                "building_id": building_id,
                "scenario_id": "published-estimate",
                "year": year,
                "annual_heat_dhw_demand": annual,
                **{
                    f"{month.lower()}_space_heating_demand":
                        as_number(row.get(f"{prefix}_{year}_{month}_Heating_Demand"))
                    for month in MONTHS
                },
                "source": "Helsinki heating demand estimate 2020-2050",
            })
        if any(value is not None and value > 0 for value in annual_values):
            positive_ids.add(building_id)
        elif any(value == 0 for value in annual_values):
            zero_ids.add(building_id)

    registry_fields = [
        "building_id", "feature_index", "city_object_uuid", "persistent_building_id", "ratu_id",
        "address", "building_use", "construction_year", "floor_count", "gross_area_m2", "volume_m3",
        "ground_level", "geometry_lod", "triangle_count", "anchor_x", "anchor_y", "anchor_z",
        "min_x", "min_y", "min_z", "max_x", "max_y", "max_z", "energy_atlas_matched",
    ]
    profile_fields = [
        "building_id", "energy_source", "heating_method", "energy_efficiency_class",
        "energy_efficiency_number", "energy_certificate_class", "energy_certificate_number",
        "energy_certificate_valid_until", "heating_system_description",
        "ventilation_system_description", "renovation_keywords", "window_replacement",
        "heat_recovery_upgrade", "wall_insulation_upgrade", "roof_insulation_upgrade", "source",
    ]
    measured_fields = [
        "building_id", "year", "district_heating_mwh", "electricity_kwh", "cold_water_m3",
        "quality_status", "source",
    ]
    projection_fields = [
        "building_id", "scenario_id", "year", "annual_heat_dhw_demand",
        *[f"{month.lower()}_space_heating_demand" for month in MONTHS], "source",
    ]
    write_csv(output_dir / "urban_buildings_registry.csv", registry_fields, registry_rows)
    write_csv(output_dir / "building_energy_profiles.csv", profile_fields, profile_rows)
    write_csv(output_dir / "measured_building_consumption.csv", measured_fields, measured_rows)
    write_csv(output_dir / "building_heating_projection.csv", projection_fields, projection_rows)

    profile_attributes = [
        "energy_source", "heating_method", "energy_efficiency_class", "energy_efficiency_number",
        "energy_certificate_class", "energy_certificate_number", "heating_system_description",
        "ventilation_system_description", "window_replacement", "heat_recovery_upgrade",
        "wall_insulation_upgrade", "roof_insulation_upgrade",
    ]
    coverage = {
        attribute: sum(clean(row.get(attribute)) is not None for row in profile_rows)
        for attribute in profile_attributes
    }
    quality = {
        "version": 1,
        "scope": "Kalasatama, Helsinki",
        "crs": "EPSG:3879",
        "origin": {"easting": origin[0], "northing": origin[1], "elevation": origin[2]},
        "gml": {
            **gml_quality,
            "uniqueBuildingCount": len(buildings),
            "renderableBuildingCount": sum(bool(record["polygons"]) for record in buildings.values()),
            "triangleCount": len(positions) // 9,
            "lodCounts": dict(Counter(record["lod"] for record in buildings.values())),
            "rawBounds": {"minimum": raw_min, "maximum": raw_max},
        },
        "energyAtlas": {
            "matchedBuildingCount": len(atlas_by_id),
            "coverage": coverage,
            "coverageFraction": {key: value / len(buildings) for key, value in coverage.items()},
        },
        "measuredConsumption": {
            "matchedBuildingCount": len(measured_ids),
            "yearCount": len(MEASURED_YEARS),
            "qualityNotice": (
                "HEKA values can be measured or allocated from rental determination units "
                "and may contain missing values or random error."
            ),
        },
        "heatingProjection": {
            "matchedBuildingCount": len(projection_ids),
            "positiveDemandBuildingCount": len(positive_ids),
            "recordedZeroBuildingCount": len(zero_ids),
            "yearCount": len(PROJECTION_YEARS),
            "annualMetric": "Heat and domestic hot water demand",
            "monthlyMetric": "Space-heating demand",
        },
        "identity": {
            "canonical": "CityGML gml:id",
            "joinPriority": ["gml:id", "normalized UUID", "VTJ-PRT diagnostic only"],
        },
        "sources": [
            {
                "name": "Helsinki 3D CityGML Kalasatama",
                "url": "https://www.hel.fi/en/decision-making/information-on-helsinki/maps-and-geospatial-data/helsinki-3d",
                "license": "See Helsinki 3D source terms",
            },
            {
                "name": "Helsinki Energy and Climate Atlas",
                "url": "https://hri.fi/data/en_GB/dataset/helsingin-3d-kaupunkimalli",
                "license": "CC BY 4.0",
            },
            {
                "name": "HEKA consumption 2015-2018",
                "url": "https://hri.fi/data/en_GB/dataset/helsingin-3d-kaupunkimalli",
                "license": "CC BY 4.0",
            },
            {
                "name": "Helsinki heating demand estimate 2020-2050",
                "url": "https://hri.fi/data/en_GB/dataset/helsingin-3d-kaupunkimalli",
                "license": "See source resource terms",
            },
        ],
    }
    expected = {
        "unique buildings": (len(buildings), 2919),
        "duplicate GML IDs": (gml_quality["duplicateBuildingIdCount"], 61),
        "energy matches": (len(atlas_by_id), 2605),
        "measured matches": (len(measured_ids), 46),
        "projection matches": (len(projection_ids), 1713),
    }
    mismatches = [
        f"{label}: {actual} != {target}"
        for label, (actual, target) in expected.items() if actual != target
    ]
    quality["expectedCountValidation"] = {"valid": not mismatches, "mismatches": mismatches}
    (output_dir / "urban_data_quality.json").write_text(
        json.dumps(quality, indent=2), encoding="utf-8"
    )
    (output_dir / "README.md").write_text(
        "# MineVis Urban runtime assets\n\n"
        "Compact derivatives prepared from the Helsinki Kalasatama CityGML, Helsinki Energy and "
        "Climate Atlas, HEKA consumption data, and the published heating-demand estimate. "
        "Energy Atlas and HEKA resources are distributed under CC BY 4.0. "
        "Source links, scope, joins, and quality notes are recorded in urban_data_quality.json.\n",
        encoding="utf-8",
    )
    if mismatches:
        raise RuntimeError("Urban expected-count validation failed:\n" + "\n".join(mismatches))
    print(json.dumps({
        "buildings": len(buildings),
        "triangles": len(positions) // 9,
        "energyProfiles": len(profile_rows),
        "measuredBuildings": len(measured_ids),
        "projectionBuildings": len(projection_ids),
        "output": str(output_dir),
    }, indent=2))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", default="local-data/urban")
    parser.add_argument("--output", default="public/data/urban")
    args = parser.parse_args()
    source = Path(args.source)
    if not source.exists() and args.source == "local-data/urban":
        source = Path("public/urban")
    prepare(source.resolve(), Path(args.output).resolve())


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"Urban preparation failed: {error}", file=sys.stderr)
        raise
