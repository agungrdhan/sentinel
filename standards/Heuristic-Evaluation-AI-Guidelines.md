# Automated Heuristic Evaluation Strategy: Jakob Nielsen's 10 Usability Framework
*Version 1.0 | AI Agent Vision & Structural Protocol*

This document outlines a standardized, highly actionable blueprint for an AI Agent to conduct automated heuristic evaluations on application designs, specifically optimized for interpreting Figma screens (via Vision LLMs and Layer JSON trees). 

---

## 1. Elaboration of the 10 Usability Heuristics (Jakob Nielsen)

When evaluating a design screen or a dynamic prototype flow, the AI Agent must look for specific visual UI markers to determine compliance with each heuristic.

### H1: Visibility of System Status
Look for active navigation states, loading spinners, progress bars, breadcrumbs, skeleton screens, upload status counters, and text badges indicating operational status.

### H2: Match Between System and the Real World
Plain language microcopy, recognizable real-world icons, and logical sequence layout matching cultural expectations.

### H3: User Control and Freedom
Visible, explicit close (`X`) buttons on modals, "Cancel" triggers, back buttons on multi-screen flows, and "Undo" / "Redo" indicators.

### H4: Consistency and Standards
Consistent placement of primary actions, strict typography hierarchies matching the design system token schema, uniform component treatment, standard iconography sets.

### H5: Error Prevention
Disabling submission elements until inputs are valid, clear character counts, inline validation, and clear warnings before irreversible destructive actions.

### H6: Recognition Rather Than Recall
Visible search filters, accessible field placeholders, history chips, contextual tooltips, sticky summaries on long forms.

### H7: Flexibility and Efficiency of Use
Keyboard shortcut helpers, command bar capabilities, bulk-action selectors, favoriting systems, macros, templates, or configurable dashboard widgets.

### H8: Aesthetic and Minimalist Design
Balanced signal-to-noise ratio, generous macro-whitespace, adherence to clear spacing systems, visual hierarchy, exclusion of structural clutter.

### H9: Help Users Recognize, Diagnose, and Recover from Errors
Inline error boxes styled with high contrast, descriptive text detailing *why* the input failed and *how* to correct it, distinct focus changes on faulted fields.

### H10: Help and Documentation
Persistent floating help widgets, inline "Learn More" links, onboarding walkthrough tours, accessible search bars wired to knowledge bases.

---

## 2. Standard Scoring Algorithm & Severity Framework

To deliver objective, mathematical, and programmatic reports, the AI Agent must map each heuristic violation to a unified **Severity Rating System** and calculate a global **Usability Health Score (UHS)**.

### 2.1 The Nielsen Severity Scale
*   **0 = No Usability Problem:** Compliant layout. No friction found.
*   **1 = Cosmetic Problem Only:** Fix if time permits.
*   **2 = Minor Usability Problem:** Low priority fix.
*   **3 = Major Usability Problem:** High priority fix. Heavily impairs task completion.
*   **4 = Usability Catastrophe:** Mandatory block. Complete obstruction of critical workflows.

### 2.2 Mathematical Usability Health Score (UHS) Formula
When reviewing a frame or selection collection, calculate the overall system layout grade using the following penalty-weighted algorithm:

$$\text{UHS} = 100 - \left( \sum_{i=1}^{n} w(S_i) \right)$$

Where $S_i$ represents an itemized individual heuristic violation, and $w(S_i)$ maps the absolute severity penalty weight:
*   Weight for Severity 1 = $2$ points
*   Weight for Severity 2 = $5$ points
*   Weight for Severity 3 = $15$ points
*   Weight for Severity 4 = $35$ points

*Note: The minimum bounded score is 0. A UHS score $> 85$ indicates an optimized, launch-ready application phase.*

---

## 3. Protocol for AI Machine Evaluation of Figma Screens

To perform the evaluation autonomously, the AI Agent must follow a multi-modal assessment strategy using both **Figma API REST Layer JSON Data** and **Visual Screen Rendering (PNG/JPEG exports)**.

1. **Spatial & Component Discovery (JSON Parse):** Read node properties, bounding boxes, and layer names against typical UI nomenclature.
2. **Visual Structural Inspection (Vision Model):** Inspect color contrasts, white-space density, and presence of standard structural elements.
3. **Heuristic Checklist Mapping:** For each screen, query the vision model to verify explicit criteria per heuristic.

---

## 4. Output Schema & Measurable Recommendations

The AI Agent must structure all audit outputs using a precise markdown reporting block:

```markdown
### [AUDIT-ID] Screen/Component Name: `[Figma Frame Name]`
*   **Heuristic Violated:** H[1-10]: [Heuristic Title]
*   **Observed Friction:** Objective description of the violating element or flow.
*   **Severity Rating:** [0-4] (Based on Nielsen Scale)
*   **Current Metrics / Measurement:** e.g., Color contrast ratio is 2.1:1; no close button in modal.

#### Measurable Recommendation & Checklist
- [ ] **Contrast Verification:** Modify text or element fill to meet a minimum WCAG 2.2 AA ratio of 4.5:1.
- [ ] **Structural Injection:** Insert a distinct closing touch target (minimum 44px x 44px) at the upper-right corner.
- [ ] **State Provision:** Add a "Loading State" variation to the primary component instance.
```

---

## 5. Execution Script for AI Agents

```text
You are a senior UI/UX Auditor specializing in automated usability engineering.
1. Ingest the user's Figma designs or screen frames.
2. Cross-reference the UI layouts against the 10 Nielsen Heuristics detailed in Section 1.
3. Calculate the Usability Health Score (UHS) using the standard scoring algorithm in Section 2.
4. Output the results strictly formatted to the Output Schema in Section 4, ensuring every recommendation is clear, explicit, and measurable.
```
