# Inspect: maximize/restore toggle + remove Enterprise variables notice

Date: 2026-07-18 · Status: approved · Ticket: AGU-46

## Problem

The Inspect table shares the 1250×889 window with the step rail, intro, and
Continue button, leaving limited room to verify a large design system. The
owner wants a fullscreen (current-window-size) mode with a way back, and the
amber "Variable values need an Enterprise plan" notice removed.

## Design

1. **Maximize toggle.** An icon button (Lucide `maximize-2`) sits at the
   right edge of the Inspect tabs row. Clicking it sets `maximized` state in
   `InspectStep`; the section then renders as a full-window overlay
   (`position: fixed; inset: 0`, plugin background) containing only the
   Tokens/Components tabs, the Name/Value header, and the scrolling table.
   The step rail, intro, and Continue button are hidden while maximized.
2. **Restore.** The same button flips to `minimize-2` with aria-label
   "Restore table"; **Esc** also exits. Focus moves to the toggle button on
   both enter and exit. Tab selection and table state carry over (same
   component, different container class).
3. **Notice removal.** Delete the `variablesNotice` alert block from the
   Inspect screen. The catalog data field stays (cache compatibility,
   possible quieter diagnostics later) — only the banner goes.

Accessibility: toggle keyboard-reachable with the global focus ring,
aria-labels state the action, Esc as the standard exit affordance (H3 -
user control and freedom).

## Rejected alternative

`figma.ui.resize()` to grow the actual plugin window — the owner asked for
fullscreen *of the current window size*, and resizing fights the 1:1 mock
sizing decision from AGU-39.

## Testing

UI-state toggle with no extractable pure logic; per repo convention
(App.tsx UI is exercised on-device, `src/core` holds the tested logic),
verified via build + the owner's built-UI walkthrough.
