# Inspect: show font size / line height for text style rows

Date: 2026-07-18 · Status: approved

## Problem

In the Inspect tab, text styles read from the REST catalog show the first 8
characters of the style key (e.g. `244ac075`) as their value, because Figma's
`/v1/files/:key/styles` endpoint returns only metadata — no typography values.
The user wants the actual font size and line height, formatted `48/100`.

## Design

1. **Enrich the catalog in `src/main.ts`.** After `fetchDsCatalog` succeeds,
   for each catalog style with `styleType === 'TEXT'`, call
   `figma.importStyleByKeyAsync(key)` (same pattern as AGU-42's
   `importVariableByKeyAsync`) and store `fontSize` + `lineHeight` on the
   `CatalogStyle` entry. Imports are capped (`TEXT_STYLE_IMPORT_CAP = 60`) so
   huge libraries stay responsive; a failed or capped import leaves the fields
   undefined. The enriched catalog is cached as before.
2. **Format as `size/lineHeight`** in a new pure helper
   `formatTypography(fontSize, lineHeight)` in `src/core/inspection.ts`:
   - `PIXELS` → `48/100`
   - `PERCENT` → `48/150%`
   - `AUTO` → `48/Auto`
3. **UI (`src/ui/App.tsx`):** catalog TEXT style rows use
   `formatTypography(...)` when the enrichment fields are present, `—` when
   not (never the key hash for TEXT styles). FILL/EFFECT/GRID catalog styles
   keep the key-hash value (out of scope).
4. **Local styles align:** `textStyleRow` becomes
   `Inter Semi Bold · 48/100` (same helper) instead of `Inter Semi Bold · 16px`.

## Rejected alternative

A second REST call to `/v1/files/:key/nodes?ids=<style node_ids>` to read
typography from the source file — avoids Plugin-API imports but adds another
network round-trip, payload caps, and parsing code. The import path matches
the existing variable-enrichment pattern.

## Testing

Unit tests in `src/core/inspection.test.ts` for `formatTypography` (all three
line-height units, fractional rounding) and the updated `textStyleRow`.
Catalog enrichment lives in `main.ts` (Figma API side), covered by the
existing convention of keeping that layer thin over tested pure helpers.
