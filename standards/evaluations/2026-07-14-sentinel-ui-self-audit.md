# Self-Audit: Why Sentinel's Own UI Passed Our Accessibility & Heuristic Gates
*2026-07-14 · Traces to Linear AGU-17 (findings from AGU-16, fixed in PR #6) · Method: `standards/Heuristic-Evaluation-AI-Guidelines.md`*

Sentinel — a plugin whose entire purpose is catching heuristic violations — shipped an
empty-state screen that violates H1 and H4. The violations themselves were fixed the same
day (AGU-16). This document answers the harder question: **why did every gate we run say
"pass"?** Each finding below names the gate that should have caught it, why it didn't, and
the prevention rule now in place.

---

## 1. Audit of the shipped screen (pre-fix), per the standard template

### [SENT-UI-01] Screen/Component Name: `Empty state — "No design-system library enabled"`
*   **Heuristic Violated:** H1: Visibility of System Status
*   **Observed Friction:** Clicking "I enabled one — re-check" produced no perceivable
    response. Ingestion resolves in milliseconds, the loading state never becomes visible,
    and the screen re-renders pixel-identically — the user cannot tell the click registered.
*   **Severity Rating:** 3 (major — blocks the user's primary recovery path; they cannot
    distinguish "still broken" from "button broken")
*   **Current Metrics / Measurement:** Feedback latency window ~0ms visible state change;
    no aria-live region; no per-action confirmation.

#### Measurable Recommendation & Checklist
- [x] **State Provision:** Button switches to a disabled "Re-checking…" state on press.
- [x] **Status Injection:** aria-live notice after a repeat run: "Re-checked — still no
      enabled library found" with the concrete Figma steps to fix it.

### [SENT-UI-02] Screen/Component Name: `All interactive controls`
*   **Heuristic Violated:** H4: Consistency and Standards (affordance) / H1 (feedback)
*   **Observed Friction:** No hover, pressed, or active styling on any control. Buttons
    read as static chips — "don't look alive."
*   **Severity Rating:** 2 (minor per control, but systemic across every screen)
*   **Current Metrics / Measurement:** 0 of 8 interactive control classes defined
    `:hover`/`:active` rules (buttons ×3, tabs, provider options, gear, thumbnails, eye).

#### Measurable Recommendation & Checklist
- [x] **Structural Injection:** Hover + pressed treatments on every interactive control,
      `prefers-reduced-motion` respected.

### [SENT-UI-03] Screen/Component Name: `Design system detected`
*   **Heuristic Violated:** H1 (status) / H6 (recognition rather than recall)
*   **Observed Friction:** The screen reported counts but never named the recognized
    library, so the user could not verify *which* design system was read — despite the
    approved mockup 1 showing "Acme DS ✓ Enabled".
*   **Severity Rating:** 2 (minor — verification requires recall/cross-checking in Figma)
*   **Current Metrics / Measurement:** `libraryName` returned by `figma.teamLibrary` was
    discarded; 0 library identifiers rendered.

#### Measurable Recommendation & Checklist
- [x] **State Provision:** Summary carries de-duplicated library names; card leads with
      "<Library name> ✓ Enabled" per mockup 1.

**UHS (pre-fix) = 100 − (15 + 5 + 5) = 75.** Below the launch gate (UHS > 85). Had this
audit been run on the *built* UI, the release would have failed the gate.

---

## 2. Why each gate passed it — root-cause per gate

| # | Gate that should have caught it | Why it didn't |
|---|---|---|
| G1 | **Phase 2 UHS gate (> 85)** | It ran against the *static mockups*, which genuinely pass (a mockup can't demonstrate hover/feedback). It was never re-run against the **built** UI. The Phase 3 exit gate checks CI (lint/tests/a11y) but has no heuristic re-audit step, so the H1/H4 regressions introduced during build were structurally invisible. |
| G2 | **Automated WCAG checks (CI + the plugin's own scanner)** | Both are deliberately scoped to the *static, design-checkable subset* — contrast, target size, text size. Interaction feedback and state changes are **runtime behaviors**, explicitly outside that subset (our own report says so). The failure was reading "Accessibility ✓" as "accessible" — a subset score treated as a full verdict. |
| G3 | **Heuristic rubric (H1/H4 markers in `src/core/heuristics.ts`)** | The H1 marker listed page-level indicators (spinners, progress bars, badges); the H4 marker listed consistency cues. Neither mentioned **control-level feedback** or **affordance**, so even an AI audit of our screens wouldn't have been directed at "do the buttons look pressable, and does each action visibly respond?" The rubric encoded the same blind spot as its authors. |
| G4 | **Definition of Done checklist** | It requires contrast ≥ 4.5:1, 44px targets, keyboard nav with visible focus — all met. There is **no line item for hover/pressed/interactive states or per-action feedback**, so DoD review passed honestly. Mockup fidelity was also never diffed against the build (the "Acme DS ✓ Enabled" row silently disappeared between mockup 1 and implementation). |

The common thread: every gate measured what is **cheap to verify statically**, and nothing
owned the **dynamic** half of usability. Three gates said "pass" and each was locally
correct — the system had a hole, not a broken gate.

---

## 3. Prevention rules ("re-training")

1. **Rubric updated (shipped with this doc, test-guarded):** the H1 marker now demands
   *immediate visible feedback for every user action — pressed/hover treatments,
   per-action confirmations, and a perceivable response when a click changes nothing on
   screen*; the H4 marker now demands *affordance — interactive elements must look
   clickable*. Unit tests fail if these cues are ever removed from the prompt, the same
   pattern as the AGU-15 manifest guard: encode runtime-only lessons as CI-checkable
   assertions.
2. **Run the heuristic audit on the built UI, not just mockups:** Phase 3 exit should
   include re-running the §1 audit against the running plugin (Sentinel can eventually
   evaluate its own panel screenshot — dogfooding). Until automated, it is a manual
   checklist step before merging any UI-touching PR.
3. **DoD addendum (proposed for CLAUDE.md §5, owner sign-off needed):** add
   *"Every interactive control has visible hover, pressed, focus, and disabled states,
   and every user action produces a perceivable response within 100ms (state change,
   spinner, or confirmation) — including actions whose outcome is 'no change'."*
4. **Mockup-to-build diff:** when a screen implements an approved mockup, list the
   mockup's visible elements and check each off in the PR description. SENT-UI-03 was a
   silent omission of an element the design already had.
5. **Vocabulary rule:** never report the WCAG subset score as "Accessibility passed" in
   internal reviews — always "static subset passed"; interaction feedback must be
   verified by hand or by heuristic audit.
