# Spatial Data Attribution & Redistribution Terms

All static geospatial files committed to this repository use sources with clear redistribution terms:

1. **`nearby_osm_context.json`**
   - **Source:** OpenStreetMap API v0.6 (`https://api.openstreetmap.org/api/0.6/map?bbox=100.5820,13.7273,100.5850,13.7297`)
   - **Coverage:** `100.5820–100.5850°E`, `13.7273–13.7297°N` (13 road ways, 96 building footprints around the illustrative demo site)
   - **Retrieved:** `2026-12-06T15:08:00Z`
   - **License / Attribution:** Open Database License (**ODbL 1.0**) — `© OpenStreetMap contributors`
   - **Height Provenance Note:** In this extract, `0/96` buildings carry an explicit OSM `height=*` or `building:levels=*` tag; all 96 surrounding footprints are rendered and labeled as **Modeled fallback (unmeasured)**.

2. **`y10_8_boundary_odbl.json`**
   - **Source:** Boundary street schedule from the **Bangkok Comprehensive Plan B.E. 2556** (Royal Gazette Vol. 130 Part 41 ก, p. 173: Soi Sukhumvit 55 / Soi Thong Lo 10 / Kh 49–Pridi 31 / Pridi Banomyong Rd / Sukhumvit Rd), traced from **OpenStreetMap API v0.6** road intersection coordinates (`2026-12-06T15:08:00Z`, **ODbL 1.0**).
   - **Note on BMA GI Platform (`MapServer/13`):** BMA's ArcGIS REST layer lists `copyrightText: สำนักผังเมืองกรุงเทพมหานคร` without an explicit redistribution license string in its layer JSON; therefore BMA polygons are **not** committed to this repository. Browser sessions may optionally query BMA `MapServer/13` (`OBJECTID: 179`) live for visual cross-check.
