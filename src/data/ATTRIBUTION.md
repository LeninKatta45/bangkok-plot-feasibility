# Spatial Data Attribution & Redistribution Terms

All static geospatial files committed to this repository use sources with clear redistribution terms:

1. **`nearby_osm_context.json`**
   - **Source:** OpenStreetMap API v0.6 (`https://api.openstreetmap.org/api/0.6/map?bbox=100.5805,13.7262,100.5865,13.7308`)
   - **Coverage:** `100.5805–100.5865°E`, `13.7262–13.7308°N` (97 road ways across 14 named Thonglor/Ekkamai streets, and 279 building footprints)
   - **Retrieved:** `2026-12-06T17:15:00Z`
   - **License / Attribution:** Open Database License (**ODbL 1.0**) — `© OpenStreetMap contributors`
   - **Height Provenance Breakdown:**
     - `0 / 279` buildings carry an explicit OSM `height=*` tag (`OSM-tagged height`).
     - `11 / 279` buildings carry an OSM `building:levels=*` tag (e.g., Quattro Condominium 36F, HQ by Sansiri 36F, Ei8ht Thonglor Residences 34F, Staybridge Suites 29F, Vasu the Residence 21F, Panjit Tower 16F), rendered at `levels × 3.2 m` (`Estimated from OSM levels`).
     - `268 / 279` footprints have neither tag and are rendered at `9.0 m` (`Modeled fallback — height unmeasured`).

2. **`y10_8_boundary_odbl.json`**
   - **Source:** Boundary street schedule from the **Bangkok Comprehensive Plan B.E. 2556** (Royal Gazette Vol. 130 Part 41 ก, p. 173: Soi Sukhumvit 55 / Soi Thong Lo 10 / Kh 49–Pridi 31 / Pridi Banomyong Rd / Sukhumvit Rd), traced from **OpenStreetMap API v0.6** road intersection coordinates (`2026-12-06T15:08:00Z`, **ODbL 1.0**).
   - **Note on BMA GI Platform (`MapServer/13`):** BMA's ArcGIS REST layer lists `copyrightText: สำนักผังเมืองกรุงเทพมหานคร` without an explicit redistribution license string in its layer JSON; therefore BMA polygons are **not** committed to this repository.
