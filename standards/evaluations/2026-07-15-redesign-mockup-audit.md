# Heuristic & Accessibility Gate: 650×450 Redesign Mockups (AGU-37)
*2026-07-15 · Gate required by AGU-37 AC-2 before implementation is ticketed · Method: `standards/Heuristic-Evaluation-AI-Guidelines.md` · Scope: the 8 mockups in the owner's Playground file (section node 27:3144), post owner-iterations v2 (typography −25%, graphic placeholders, dash convention).*

## 1. Heuristic walkthrough (Nielsen's 10, all 8 screens)

| Heuristic | Verdict | Evidence in the mocks |
|---|---|---|
| H1 Visibility of status | Pass | Persistent labeled step list (active pill, ✓ completed); progress rows with bar/queued states; Re-check buttons with explicit result notices carried over from the shipped lessons. |
| H2 Match with real world | Pass | Plain-language copy throughout; provider names verbatim; Figma-native terms (library, styles, components). |
| H3 User control & freedom | Pass | Completed sidebar steps double as back navigation; "Continue anyway" and "Skip" escape hatches; Settings has ← Back; report has "← Scan another frame". |
| H4 Consistency & affordance | Pass w/ note | One button system (primary/secondary/ghost), one card system, Lucide icons per the framework standard. **Note (SENT-RD-02):** sidebar "Settings" footer row and completed-step rows must get visible hover/pressed states in code — flat in static mocks by nature. |
| H5 Error prevention | Pass | Test-before-save on source/key; disabled-until-filled implied by shipped behavior; consent step preserved. |
| H6 Recognition over recall | Pass | Verified DS name shown with provenance; counts visible; selected screen confirmed with ring + name + ✓. |
| H7 Flexibility & efficiency | Pass | Skip paths; persistent sidebar jump-back; landscape two-column grids reduce scrolling. |
| H8 Aesthetic & minimalist | Pass | Denser type ramp per owner direction; graphic placeholder slots structured (component-based), not noise. |
| H9 Error recovery | Pass | Re-checked alert with concrete Figma steps; provider-error pattern (message + hint + retry) carried over. |
| H10 Help & documentation | Pass | Token-creation hint on source step; WCAG-subset and AI-variance disclaimers on report. |

## 2. Findings (severity per Nielsen scale)

### [SENT-RD-01] Mock type ramp below accessible floor
* **Heuristic/A11y:** WCAG readability / H8
* **Observed:** owner-directed −25% ramp puts body at 8.5–9.5px and captions at 8px in the mocks.
* **Severity:** 1 (cosmetic at mock level; would be severity 3 if shipped literally)
* **Prevention:** binding implementation constraint — body ≥11px, captions ≥10px, heading ≥14px; mock density achieved via spacing, not sub-legible type. Recorded on AGU-37 and in the implementation ticket.

### [SENT-RD-02] Static mocks can't show interaction states
* **Heuristic:** H1/H4 (the exact blind spot from the 2026-07-14 self-audit)
* **Severity:** 1 (design-artifact limitation, not a design decision)
* **Prevention:** implementation must apply the DoD interaction-state rule (hover/pressed/focus/disabled on every control, incl. sidebar step rows and Settings footer) and the built-UI re-audit — both already mandatory in CLAUDE.md §5.

**UHS = 100 − (2 + 2) = 96 → gate (UHS > 85) PASSED.**

## 3. Contrast spot-check (tokens.css pairs used by the mocks)

| Pair | Ratio | Verdict |
|---|---|---|
| `--white` #F0F0F0 on `--ink-950` #0A130D | ≈16.6:1 | Pass |
| `--ink-muted` #A7B3A2 on `--ink-950` / `--ink-900` | ≈8.6:1 / ≈7.9:1 | Pass |
| `--sage-300` #B3CE8C text on dark surfaces | ≈10.9:1 | Pass |
| `--black` #101010 on `--sage-300` (primary buttons) | ≈11.0:1 | Pass |
| Status text (success/warning/danger 400s) on their 16% tints over ink | ≥4.6:1 | Pass |

All pairs come from the already-AA-verified token sheet; the redesign introduces no new color pairs.

## 4. Gate decision

**PASS (UHS 96 > 85; no AA contrast failures).** Implementation may be ticketed, carrying two binding constraints: the ≥11px body type floor (SENT-RD-01) and full interaction states + built-UI re-audit (SENT-RD-02). Copy convention: regular dashes only (owner direction, applies to code strings too).
