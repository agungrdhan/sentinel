# Sentinel — Phase 3 Build Kickoff (for Claude Code)

This repo carries the full framework (`CLAUDE.md` + `standards/` + `skills/`) plus Sentinel's
own PRD and design system. Open it in **Claude Code** and the standards auto-load. Follow the
pipeline in `CLAUDE.md` §3 Phase 3.

---

## 1. One-time setup in Claude Code

Connectors don't carry over from Cowork — add them here:

- **GitHub:** authenticate via `gh auth login` or set `GITHUB_PERSONAL_ACCESS_TOKEN`
  (fine-grained token, scoped to the `sentinel` repo, with Contents + Pull requests: read/write).
- **Linear MCP:** `claude mcp add` the Linear server (for FR ↔ PR cross-referencing).
- **Figma MCP:** `claude mcp add` the Figma server (to read design context in later FRs).

Verify: `claude mcp list` shows GitHub, Linear, Figma before you start.

---

## 2. Repo layout

```
CLAUDE.md            ← framework operating context (auto-loaded)
standards/           ← PRD, heuristics, accessibility, workflow
skills/              ← GitHub / Linear / Mobbin / Higgsfield MCP protocols
PRD.md               ← Sentinel product requirements
design/
  tokens.css         ← design tokens (dark theme, WCAG 2.2 AA verified) — USE THESE
  tokens.md          ← token usage + contrast rules
  mockups.html       ← the six approved screens
PHASE-3-KICKOFF.md   ← this file
```

---

## 3. Tech stack (from the PRD)

- **Main thread:** TypeScript + Figma Plugin API (`figma.*`, `figma.teamLibrary`).
- **UI:** React iframe, styled with `design/tokens.css`. Bundle with esbuild or vite.
- **Structure:** `manifest.json`, `src/main.ts` (plugin), `src/ui/` (React), message passing between them.

---

## 4. Definition of Done (from CLAUDE.md §5 — enforced)

- Meets the FR's Given/When/Then acceptance criteria.
- WCAG 2.2 AA respected; interactive targets ≥ 44px; keyboard-navigable with visible focus.
- Code behind a `feature/` branch → PR into `development` (never `main`).
- PR URL cross-referenced in the matching Linear issue.
- CI green: lint, tests (≥ 80% on core scan/scoring logic), a11y checks.
- Empty, loading, and error states handled.

---

## 5. First slice — the deterministic core (no AI dependency)

**FR-01 — Design System Ingestion (Linear AGU-5, Urgent)**
- Read enabled library variable collections (`figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync`) + local styles/components.
- Report counts within 5s; guided empty state when no library is enabled.

**FR-04 — Consistency Scan & Score (Linear AGU-8, Urgent)**
- Scan the selected frame; flag raw values not bound to tokens/styles + detached components.
- Output a Consistency Score (bound vs total design decisions) + a violation list with node name + property.

Then proceed: FR-02, FR-03 → FR-10 (settings) + FR-07 (AI heuristics) → FR-05/06/08/09.

---

## 6. Kickoff prompt (paste into Claude Code)

> Read CLAUDE.md and the standards. Scaffold a Figma plugin: TypeScript + Figma Plugin API
> (main thread) and a React iframe UI styled with design/tokens.css. Implement FR-01 and FR-04
> per the acceptance criteria in Linear AGU-5 and AGU-8. Handle empty/loading/error states.
> Work on a `feature/ds-ingestion-consistency` branch, add lint + unit tests for the scan/scoring
> logic, open a PR into `development`, and cross-reference the PR URL in AGU-5 and AGU-8. Do not
> push to main.

---

## 7. Guardrails (non-negotiable)

- Work on `feature/` branches → PR into `development`. `main`/`production` is read-only.
- Any feature beyond the locked MVP → log as `advanced-phase-2` in Linear, don't build it.
- Every commit explains *why* and links the tracking ID (AGU-xx).
