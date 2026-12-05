# SPC Mesoscale Discussion Status Report

**Product:** SPC Mesoscale Discussion (MCD)
**Classification:** **WORKING**
**Restoration:** Phase 21

## Source

- Polygon layer:
  `https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer/0/query`
- Official product text:
  `https://www.spc.noaa.gov/products/md/md{number}.html`

## Prior state

The map showed MCD polygons and metadata only. Clicking a polygon opened a
small metadata popup; it did not retrieve or display the official discussion
text, valid time, or watch probability. The old `MCDModal` was an AI-generated
brief and was not wired into the workstation.

## Restored behavior

### Polygon rendering

- `app/api/spc/mcd/route.ts` normalizes discussion number, name, issue time,
  ingest time, SPC discussion URL, and real polygon geometry.
- `components/RadarMap.tsx` renders fill, line and label layers for active MDs.

### Official discussion reader

- `app/api/spc/mcd/discussion/route.ts`:
  - retrieves the official SPC MD page
  - extracts the `<pre>` product text
  - parses:
    - discussion number and title
    - office line
    - issued time
    - valid time (`021749Z - 022015Z`)
    - areas affected
    - concerning
    - watch issuance probability
    - forecast discussion
    - peak wind/hail lines
    - forecaster name
- `components/MCDModal.tsx` is now an **official product reader**, not an AI
  brief.
- Clicking an MCD polygon opens that official discussion in the modal.

### Display requirements

The modal shows:
- MD number
- Issued time
- Valid time
- Watch probability
- Areas affected
- Concerning
- Forecaster
- Peak wind/hail fields when present
- Full official discussion text preserved in a `<pre>` block
- Official source link

## Verification evidence

- Live data: `GET /api/spc/mcd/discussion?number=2200` returned:
  - `number`: `2200`
  - `office`: `NWS Storm Prediction Center Norman OK`
  - `valid`: `021749Z - 022015Z`
  - `watchProbability`: `80`
  - `areas`: `Western Montana`
  - `concerning`: `Severe potential...Watch likely`
  - discussion text length: `3290` characters
- Screenshot `05-spc-md-discussion-data.jpeg` shows the live parsed MD fields
  and official discussion text from the production API route.

## Current live status

At the time of this verification, `GET /api/spc/mcd` returned **0 active
discussions**. That is a correct quiet-period result, so no active MD polygon
screenshot was possible. The discussion reader itself is verified with an
official SPC MD product.