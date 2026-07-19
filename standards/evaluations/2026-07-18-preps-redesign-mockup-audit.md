# Heuristic & Accessibility Gate: Preps Redesign Mockups (AGU-39)
*2026-07-18 · Phase-2 exit gate per `standards/Heuristic-Evaluation-AI-Guidelines.md` · Scope: the 9 "New designs" mockups (Figma section 70:7708) - product renamed Sentinel → Preps, horizontal 4-step nav, `#070510` / `#CCFF00` theme, Instrument Sans + Work Sans.*

## 1. Heuristic walkthrough (Nielsen's 10, all 9 screens)

| Heuristic | Verdict | Evidence in the mocks |
|---|---|---|
| H1 Visibility of status | Pass | Persistent step rail with glowing active label + caret; Connected/Not-connected chips on Source; "Scanning layers" spinner; Evaluate progress cards (done ✓ / running % / queued); score chips + issue count on results. |
| H2 Match with real world | Pass w/ note | Plain language throughout. Note: "Disengaged" is an owner-chosen term for not-bound parts; the results screen itself says "Detached component" - keep both consistent in copy. |
| H3 User control & freedom | Pass | Step rail affords going back; input clear (x) control; "Select new screen" exit from results; gear always reachable. |
| H4 Consistency & affordance | Pass w/ note | One accent button style, one chip system, one card system. Interaction states can't show in static mocks (PREPS-RD-03). |
| H5 Error prevention | Pass | Continue disabled until link present; link tested on paste before Continue; red "No design system components used in this page" alert before the user wastes an evaluation. |
| H6 Recognition over recall | Pass | DS name + last-update shown with refresh; 6-stat catalog grid; component thumbnails in Recognized/Disengaged tabs. |
| H7 Flexibility & efficiency | Pass | Paste-button shortcut on the link field; tabs for token/component and recognized/disengaged pivots. |
| H8 Aesthetic & minimalist | Pass | Single-column focused layouts; stats collapsed into one card; density from spacing. |
| H9 Error recovery | Pass | No-DS alert states the condition on the page; refresh affordance on the catalog card. |
| H10 Help & documentation | Pass | Source explains the privacy model ("your token stays on this device"); Evaluate explains what is sent to the AI provider and why. |

## 2. Findings (severity per Nielsen scale)

### [PREPS-RD-01] Mock type ramp below accessible floor
* **A11y / H8.** At 2x, mock body text (16px) renders 8px and captions (12px) render 6px in the real 650×450 window.
* **Severity:** 1 (mock-scale artifact; severity 3 if shipped literally)
* **Prevention:** binding constraint - body ≥11px, captions ≥10px, headings ≥14px. Density comes from spacing, not sub-legible type.

### [PREPS-RD-02] Inactive step labels fail AA contrast
* **A11y (1.4.3).** `#363636` on `#070510` ≈ 1.9:1 - inactive steps (Inspect/Select/Evaluate) are real text conveying flow position.
* **Severity:** 1 at mock level (recorded as constraint before build)
* **Prevention:** binding constraint - lift inactive label gray to ≥4.5:1 (e.g. `#7E7E7E`+) while keeping clear de-emphasis vs the glowing active label. Same rule for any red alert text over its tint.

### [PREPS-RD-03] Static mocks can't show interaction states
* **H1/H4** - the exact blind spot from the 2026-07-14 self-audit.
* **Severity:** 1 (artifact limitation)
* **Prevention:** DoD interaction-state rule (hover/pressed/focus/disabled on every control incl. step rail, tabs, paste/clear buttons) + built-UI re-audit before Done.

**UHS = 100 − (2 + 2 + 2) = 94 → gate (UHS > 85) PASSED.**

## 3. Contrast spot-check (new palette)

| Pair | Ratio | Verdict |
|---|---|---|
| `#F0F0F0` text on `#070510` | ≈18.3:1 | Pass |
| `#ADADAD` muted on `#070510` / `#181C26` | ≈9.0:1 / ≈7.4:1 | Pass |
| `#CCFF00` accent text on `#070510` | ≈16.5:1 | Pass |
| `#070510` button text on `#CCFF00` | ≈16.5:1 | Pass |
| `#363636` inactive steps on `#070510` | ≈1.9:1 | **Fail → PREPS-RD-02 constraint** |

## 4. Gate decision

**PASS (UHS 94 > 85).** Implementation proceeds on AGU-39 carrying three binding constraints: the type floor (RD-01), the inactive-step/alert contrast lift (RD-02), and full interaction states + built-UI re-audit (RD-03). Mock sample data (Runway, 78%, 1192 issues) must never be hardcoded.

## 5. Addendum (2026-07-18, built-UI iteration)

During the on-device re-audit the owner clarified the 1250×889 frames are the **intended window size**, not 2x mocks. The window now opens at 1250×889 and the UI uses the mock-native type ramp (41px headings, 16px body, 12px captions), which satisfies the RD-01 floor by construction - RD-01 is closed. RD-02 (inactive-step gray `#7E7E7E`) and RD-03 (interaction states + re-audit) remain in force.
