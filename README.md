# Bangkok Zone ย.10-8 Plot Feasibility Tool (V1)

Early-stage architectural & zoning feasibility tool for Bangkok Comprehensive Plan B.E. 2556 zone **`ย.10-8`** (Thonglor / Watthana / Khlong Toei).

> **Feasibility tool, not a permit determination.** Legal frontage, continuous road right-of-way (ROW), and surveyed parcel boundaries (`โฉนด`) must be verified on site and with the Bangkok Metropolitan Administration (BMA). Unknown inputs never produce a passing status.

## V1 Scope & Known Limits
- **Supported zone:** Bangkok **`ย.10-8`** only. Plots outside or crossing the boundary are flagged and blocked from passing.
- **Modeled building scope:** Below-high-rise (`< 23.0 m` height and `< 10,000 m²` GFA) **Condo** (`อาคารอยู่อาศัยรวม`) and **Small Office** (`สำนักงาน`). This threshold defines the V1 modeled design cap—not an exemption from fire, structural, or municipal rules.
- **Out of V1 scope:** FAR bonuses (Clause 57), large-commercial rules (`> 5,000 m²` Clause 17(9) / BMA Ord. 2548 retail details), full parking stall layout, EIA filing workflows, and MR 33 high-rise/extra-large permitting.

## Local Development & Tests
```bash
npm install
npm run test
npm run dev
```
