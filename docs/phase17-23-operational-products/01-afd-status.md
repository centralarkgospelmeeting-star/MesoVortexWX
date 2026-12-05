# AFD Status Report

**Product:** NWS Area Forecast Discussion (AFD)
**Classification:** **WORKING**
**Restoration:** Phase 17

## Implementation

- New official retrieval route: `app/api/afd/route.ts`
  - `?list=1` returns the live NWS AFD office list from
    `https://api.weather.gov/products/types/AFD/locations`.
  - `?lat&lon` resolves the Weather Forecast Office through
    `https://api.weather.gov/points/{lat},{lon}`.
  - `?office=XXX` retrieves the most recent AFD directly.
  - Product body is retrieved from `https://api.weather.gov/products/{id}`
    and returned unmodified apart from CRLF/end-of-line normalization.
- New UI reader: `components/AFDWorkspace.tsx`
  - Office selector populated from all NWS AFD offices.
  - Displays **WFO**, **issuance timestamp**, product name, WMO collective ID,
    retrieval time, and the official product text in a `<pre>` block.
  - Refreshes with the current map point's WFO by default.
- Wired to the workstation menu and panel:
  `app/page.tsx` → menu item **Area Forecast Discussion**, `PANEL_LABELS.AFD`,
  and `openPanel === 'AFD'`.

## Preserved formatting

The official `productText` is returned and rendered as pre-wrapped text.
Section headers, `&&`, `...KEY MESSAGES...`, update blocks, and blank-line
paragraph breaks are preserved. No summarization, rewrite, or AI-generated
briefing is applied.

## Verification evidence

- Live office list: `GET /api/afd?list=1` returned `ok:true` and the full NWS
  locations object.
- Live point resolution + AFD body:
  `GET /api/afd?lat=34.836&lon=-92.262` returned:
  - `office`: `LZK`
  - `issuanceTime`: `2026-12-05T00:17:00+00:00`
  - `productName`: `Area Forecast Discussion`
  - text length: `7615` characters
- Screenshot: `02-afd-lzk.jpeg` shows the LZK AFD text, WFO, issued time,
  WMO header `FXUS64`, and product name.

## Honest failure behavior

If the office cannot be resolved, the AFD list is unavailable, the office has
no current product, or the product has no text, the route returns
`ok:false` with an explicit reason and the panel shows
`DATA UNAVAILABLE` instead of fabricating discussion text.