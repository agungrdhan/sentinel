# Product Requirement Document — Sentinel (Design Compliance Companion)
*Version 1.0 · Working title "Sentinel" · Platform: Web (Figma plugin) · Author: Agung · 2026-07-14*

> Built to `standards/PRD-Standard-Framework.md`. A Figma plugin that acts as a friendly
> guardrail: it scores a selected screen for design-system consistency, WCAG 2.2
> accessibility, and Nielsen's 10 usability heuristics, and returns actionable recommendations.

---

## 1. Document Control & History

| Version | Date | Author | Role | Description of Changes | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| v1.0 | 2026-07-14 | Agung | Product Owner | Initial PRD from concept + Phase 1 research | Draft |

### Stakeholders & Approvals
*   **Product Lead:** Agung
*   **UX/UI Design Lead:** `[TBD]`
*   **Tech Lead / Architect:** `[TBD]`
*   **QA Lead:** `[TBD]`

---

## 2. Executive Summary & Objectives

### 2.1 Product Vision
Sentinel is a Figma plugin that lets designers self-check a screen against their own
design system, accessibility standards, and usability heuristics *before* handoff. It is a
friendly guardrail — not a gatekeeper — that keeps quality and consistency high without
requiring a reviewer in the loop for every iteration.

### 2.2 Problem Statement
Designers drift from the design system (detached components, hard-coded colors/spacing),
ship accessibility issues (low contrast, small targets), and miss usability problems that
only surface in review or, worse, in production. Existing tools solve these in isolation:
linters check consistency, separate plugins check contrast, and *nothing* scores against
Nielsen's heuristics. There is no single "is this screen ready?" signal.

### 2.3 Business Value & Goals
Consolidate three quality checks into one workflow, reduce review cycles and rework, and
raise baseline design quality. Differentiator: the only plugin uniting design-system
consistency + WCAG 2.2 + heuristic evaluation with AI recommendations.

### 2.4 Success Metrics (KPIs)
*   **Activation:** % of installs that complete a first full evaluation ≥ 40%.
*   **Engagement:** Median evaluations per active user per week ≥ 3.
*   **Value signal:** % of flagged recommendations marked "helpful" ≥ 60%.
*   **Reliability:** Consistency/WCAG scan completes on a typical screen in < 5s; crash-free plugin sessions > 99%.

---

## 3. User Personas & Target Audience

### 3.1 Primary Persona — "The Product Designer"
*   **Profile:** Mid-level product designer on a team with an established design system.
*   **Needs:** Fast self-review, confidence they're on-system, catch a11y issues early.
*   **Comfort:** High Figma fluency; willing to paste an AI API key if guided.

### 3.2 Secondary Persona — "The Design System Owner"
*   **Profile:** Maintains the library; wants adoption and consistency across the team.
*   **Needs:** Visibility into where teammates drift from the system.

### 3.3 Core User Stories (Jobs-To-Be-Done)
*   **US-01:** As a designer, I want to scan my screen against our design system so that I can fix detached/off-system layers before handoff.
*   **US-02:** As a designer, I want an accessibility check so that I catch contrast and target-size issues early.
*   **US-03:** As a designer, I want a heuristic evaluation with recommendations so that I improve usability without waiting for a reviewer.
*   **US-04:** As a user, I want to add my own AI API key with clear setup guidance so that the AI features work and I can fix errors myself.

---

## 4. Scope & Release Strategy

### 4.1 MVP Philosophy (Phase 1)
Deliver the full evaluate-and-report loop against an **enabled Figma library** with all
three analyses and a multi-provider bring-your-own-key settings page. Prove the unified
"screen readiness" value on single-screen evaluation.

### 4.2 Advanced Philosophy (Phase 2+)
Cross-file design-system reading via the Figma REST API (by URL + token), one-click
auto-fix/re-link, multi-screen batch runs, historical score trends, and report export.

### 4.3 High-Level Release Milestones
1.  **Alpha (internal):** `[TBD]` — consistency + WCAG scan on enabled library.
2.  **Beta (cohort):** `[TBD]` — heuristic AI eval + settings page.
3.  **GA (MVP launch):** `[TBD]`.
4.  **Advanced rollout:** `[TBD]`.

---

## 5. Scope Differentiation & Feature Matrix

| Product Component | MVP Scope (Phase 1) | Advanced Scope (Phase 2+) | Priority (MoSCoW) |
| :--- | :--- | :--- | :--- |
| **DS ingestion** | Read **enabled published library** variables/styles + local components. | Read an **external DS file by URL** via Figma REST API + token. | Must (MVP) / Should (Adv) |
| **Consistency scan** | Detect off-system layers; score + violation list. | Custom rules / severity weights. | Must (MVP) / Could (Adv) |
| **DS recommendations** | Suggest closest matching DS component/token. | One-click auto-fix / re-link. | Must (MVP) / Should (Adv) |
| **Accessibility (WCAG 2.2)** | Contrast, touch target (24×24 AA floor per SC 2.5.8; 44×44 AAA/HIG advisory per SC 2.5.5), text sizing — design-checkable subset. | Focus-order annotation, expanded criteria. | Must (MVP) / Should (Adv) |
| **Heuristic eval (Nielsen 10)** | AI-vision scoring; per-heuristic + overall UHS; recs when non-compliant. | Trend tracking, benchmarks. | Must (MVP) / Could (Adv) |
| **AI settings (BYO key)** | Multi-provider selector, key entry, Test Connection, clientStorage, error states. | Team/shared config. | Must (MVP) / Should (Adv) |
| **Reporting** | In-plugin unified report (3 scores + lists + recs). | Export (PDF/CSV), history. | Must (MVP) / Should (Adv) |
| **Scope of evaluation** | Single selected screen/frame. | Multi-screen / batch. | Must (MVP) / Could (Adv) |

---

## 6. Functional Requirements & Acceptance Criteria

### FR-01: Design System Ingestion (Enabled Library) — Must (MVP)
*   **Description:** Read variables, styles, and components from the file's enabled published library (and local styles/components) via the Plugin API.
*   **Acceptance Criteria:**
    *   *Given* the user has a design-system library enabled in the current file, *When* they open the plugin, *Then* the plugin reads the available library variable collections and local/enabled components and reports counts within 5s.
    *   *Given* no library is enabled, *When* the plugin loads, *Then* it shows an explanatory empty state with a link to Figma's "enable library" step (since the Plugin API cannot enable libraries).

### FR-02: Design System Inspection View — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* the design system was read, *When* the user views the inspection screen, *Then* each token shows name/type/value and each component shows name/key/variant properties.
    *   *Given* the user reviewed the data, *When* they tap **Continue**, *Then* the plugin advances to screen selection.

### FR-03: Screen Selection — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* the user is on the selection step, *When* they select a top-level frame, *Then* the plugin confirms the selection with a thumbnail/name.
    *   *Given* nothing valid is selected, *When* they click evaluate, *Then* the plugin blocks with "Select a frame to evaluate."

### FR-04: Consistency Scan & Score — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* a valid screen is selected, *When* the scan runs, *Then* each layer using a raw color/spacing/type value instead of a bound token/style is listed with its node name and the specific off-system property.
    *   *Given* the scan completes, *Then* a Consistency Score (0–100%) is shown, computed as bound-vs-total design-decision points.

### FR-05: Design System Recommendations — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* a detached component or raw value is flagged, *When* the user expands it, *Then* the plugin shows the nearest DS match as a recommendation.
    *   *Given* no reasonable match exists, *Then* the plugin says so rather than forcing a suggestion.

### FR-06: WCAG 2.2 Accessibility Checks — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* the screen is scanned, *When* a text/background pair falls below its required ratio, *Then* it is listed with the measured ratio, required ratio, and a suggested fix.
    *   *Given* an interactive element is smaller than 24×24px, *Then* it is flagged as a WCAG 2.2 AA failure (SC 2.5.8) with its measured size; *Given* it measures 24–43px, *Then* a non-scoring best-practice advisory suggests ≥ 44×44px (WCAG AAA 2.5.5 / Apple HIG).
    *   *Given* the report renders, *Then* it states clearly that the score covers the design-checkable subset of WCAG 2.2 AA, not runtime behaviors.

### FR-07: Heuristic (Nielsen 10) AI Evaluation — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* a valid AI key is configured, *When* the heuristic eval runs, *Then* the plugin returns a score per heuristic (H1–H10), an overall UHS, and a recommendation for each non-compliant heuristic.
    *   *Given* no key / an invalid key, *When* the user starts evaluation, *Then* the heuristic section shows a clear "AI not configured" state, while consistency + WCAG results still render.
    *   *Given* the provider returns an error/timeout, *Then* the section shows the error with a retry, and the other two analyses are unaffected.

### FR-08: Scanning / Progress State — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* evaluation starts, *When* analyses are running, *Then* the plugin shows a progress/scanning state per analysis (consistency, WCAG, heuristic) and disables re-submit.

### FR-09: Unified Results Report — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* all analyses finish, *Then* the report shows Consistency %, Accessibility %, and Heuristic UHS, each expandable to its issues + recommendations.
    *   *Given* an analysis was skipped, *Then* the report marks it clearly rather than showing a false score.

### FR-10: AI Provider Settings (Multi-Provider, BYO Key) — Must (MVP)
*   **Acceptance Criteria:**
    *   *Given* the settings page, *When* the user selects a provider and pastes a key and clicks **Test Connection**, *Then* a success or a specific error (invalid key / rate-limited / model unavailable / network) is shown with a remediation hint.
    *   *Given* a key is saved, *Then* it is stored in `figma.clientStorage`, never transmitted anywhere except the selected provider over HTTPS, and is masked in the UI.
    *   *Given* the user clears the key, *Then* it is removed from `clientStorage`.

---

## 7. UX/UI & Design Standards

*   **Design tokens:** `design/tokens.css` (dark theme, WCAG 2.2 AA verified). Base font Inter.
*   **Accessibility Mandate:** The plugin UI must itself align with **WCAG 2.2 AA** — contrast ≥ 4.5:1, full keyboard navigation, and touch targets at the 44×44px best practice (AA requires 24×24 per SC 2.5.8; we hold our own UI to the AAA/HIG figure).
*   **Flow:** Open plugin → DS ingestion → inspection (Continue) → screen selection → evaluate → progress state → unified report → (settings reachable throughout).

---

## 8. Non-Functional Requirements (NFRs)

*   **Performance:** Consistency + WCAG scan on a typical screen (≤ ~500 nodes) in < 5s; heuristic eval latency depends on the chosen provider.
*   **Security & Privacy:** API keys stored only in `figma.clientStorage`; the selected screen image is sent only to the user's chosen provider over HTTPS, only on heuristic eval, with the user informed before the first send. No design content telemetry without opt-in.
*   **Platform:** Figma (desktop + browser), current Plugin API. Stack: TypeScript + Figma Plugin API; React iframe UI; esbuild/vite.

---

## 9. Risks, Assumptions & Dependencies

*   **Dependency-01:** Design system must be **enabled as a library** — the Plugin API cannot enable libraries programmatically (Phase 2 REST-API path removes this).
*   **Risk-02 (AI reliability):** Heuristic scores are AI-generated and non-deterministic. *Mitigation:* fixed rubric; keep consistency + WCAG deterministic and independent.
*   **Risk-03 (WCAG coverage):** Static design can't verify runtime a11y. *Mitigation:* scope the score to design-checkable criteria.
*   **Assumption-04:** Users supply their own AI key; costs/limits are theirs.
*   **Risk-05 (scope creep):** Auto-fix, batch, REST-API reading are Phase 2 and locked out of MVP.

---

## 10. End-to-End Stage Checklists

### Stage 1: Design Phase Gate
* [ ] Every Must-Have FR has an approved high-fidelity mockup.
* [ ] Flows cover empty (no library), loading (scanning), and error (AI failure) states.
* [ ] Plugin UI passes WCAG 2.2 AA contrast.

### Stage 2: Engineering Ingestion Gate
* [ ] Every FR is a Linear issue with a unique ID (team AGU).
* [ ] Plugin architecture (main thread vs iframe UI) and provider-adapter interface approved.
* [ ] Phase 2 features excluded from the active backlog.

### Stage 3: QA & Testing Validation Gate
* [ ] Given/When/Then criteria converted into test cases.
* [ ] ≥ 80% coverage on core scan/scoring logic.
* [ ] Tested across Figma desktop + browser.

### Stage 4: Launch Readiness Gate
* [ ] Crash-free session rate > 99%.
* [ ] KPI instrumentation active.
* [ ] Provider error paths verified for each supported provider.
