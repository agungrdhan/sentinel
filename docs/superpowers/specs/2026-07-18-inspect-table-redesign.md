# Inspect: Official label / Parent / Child table structure

Date: 2026-07-18 · Status: approved · Ticket: AGU-51
Design source: Figma Playground `92grZrFhMeWL1O8Y6zs7uC` node `92-3452` (maximized view).

## Structure

Rows bucket into **sections** by token kind ("official label": Text Styles,
Layout guide styles, Color Styles, Effect styles, per-type Variables,
Components), ordered per the design. Within a section, "/" name paths
resolve by one rule:

- a group that contains deeper groups → **Parent** line (16px white, no icon);
- a group holding only rows → collapsible **Child** header (Lucide
  `circle-minus`/`circle-plus` in accent, 8px vertical padding, left→right
  band `rgba(240,240,240,0)→0.05`), rows indented 32px;
- leaves with no grouping sit directly under the section label; a parent's
  direct leaves render as rows before its child groups.

Rows: 16px Work Sans Medium name + type caption at 25% opacity (4px gap),
hairline `rgba(240,240,240,0.1)` separator except last-in-group, 16px gap
between rows, two equal flex columns (24px gap) so the value column starts
at the halfway point; 24px/6px-radius swatch 4px before the value text.
Section label: Work Sans Medium 24px, accent `#CCFF00`, capitalized.
Table header: "Properties Name" / "Value", 20px muted, same two-column grid.

Value formats aligned to the mock: gradient stops `#6E64E7 • #F08000`,
gradients past 3 stops `N stops`, multi-fill `N fill types`.

**Deviation:** the mock renders *Updated* (grids) as a plain parent but
*Base* (variables) — structurally identical — as a collapsible child; one
consistent rule applies (groups holding only rows are always collapsible
children).

## Implementation

- `src/core/inspection.ts`: `buildTokenSections` + `officialLabel` (pure,
  tested) replace `groupByNamePath`; `paintsValue` separators updated.
- `src/ui/App.tsx`: `TokenTable` component renders sections with collapse
  state keyed by stable section paths; both tabs share it (Components under
  a "Components" label with variants as the caption).
- `src/ui/ui.css`: table styles per the mock's measurements.

## Verification

191 unit tests (section builder cases: parent/child nesting, ungrouped
rows, single-segment children, section order, mixed leaves+groups) plus a
headless-Chrome render of the built CSS compared against the mock.
