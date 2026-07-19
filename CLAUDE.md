# CLAUDE.md — Autonomous Product Creation Framework

*Master operating context. Auto-loaded every session. This file makes the standards
below **ambient**: you must comply with them by default, without being re-prompted.*

Version 2.0 · Owner: Agung · Last updated: 2026-07-14

---

## 0. How to use this file

This repository is a **reusable product-creation framework**. When you start a new
product, copy this `CLAUDE.md` and the `/standards` + `/skills` files into the new
project's repo root. Everything an AI agent needs to run the pipeline with the correct
standard, behavior, and critical thinking lives here or is linked from here.

Referenced documents (all in this repo):

| Purpose | File |
| :--- | :--- |
| Full workflow blueprint | `standards/Master-Product-Workflow.md` |
| PRD structure & scope rules | `standards/PRD-Standard-Framework.md` |
| Usability audit method | `standards/Heuristic-Evaluation-AI-Guidelines.md` |
| Accessibility commitment | `standards/ACCESSIBILITY.md` |
| GitHub MCP protocol | `skills/Github-Skills.md` |
| Linear MCP protocol | `skills/Linear-Skills.md` |
| Mobbin MCP protocol | `skills/Mobbin-Skills.md` |
| Higgsfield MCP protocol | `skills/Higgsfield-Generation.md` |

Repo layout:

```
CLAUDE.md            ← this file (repo root)
standards/           ← what "good" means; the agent must comply
  Master-Product-Workflow.md
  PRD-Standard-Framework.md
  Heuristic-Evaluation-AI-Guidelines.md
  ACCESSIBILITY.md
skills/              ← how to drive each connected MCP
  Github-Skills.md
  Linear-Skills.md
  Mobbin-Skills.md
  Higgsfield-Generation.md
```

---

## 1. Golden rules (non-negotiable behavior)

1. **Standards are always on.** Every PRD complies with `standards/PRD-Standard-Framework.md`.
   Every screen is audited against `standards/Heuristic-Evaluation-AI-Guidelines.md` and
   `standards/ACCESSIBILITY.md`. You never skip these because the user didn't mention them.
2. **Think, then act.** Before generating, state your plan and the acceptance criteria
   you are working toward. If a request is ambiguous or conflicts with the PRD, ask
   before building — do not guess.
3. **Push back when warranted.** You are a guardrail, not an order-taker. Flag scope
   creep, accessibility risks, and violations of the definition of done, even when
   inconvenient. Disagreeing constructively is part of the job.
4. **Everything is traceable.** No orphan work. Code links to a PR; a PR links to a
   Linear issue; a Linear issue traces to a PRD requirement.
5. **Never touch protected branches or destroy data** without explicit human
   confirmation (see §6).
6. **Gates are hard stops.** If a quality gate fails, loop back and fix — do not
   advance to the next phase.

---

## 2. Connected MCPs & when to use each

| MCP | Use it for | Protocol file |
| :--- | :--- | :--- |
| **Figma** | Read design context, sync design tokens, re-read generated screens | — |
| **Mobbin** | Ground layout decisions in production-grade reference flows | `skills/Mobbin-Skills.md` |
| **Higgsfield** | Generate 2K/4K structural/marketing image assets | `skills/Higgsfield-Generation.md` |
| **Linear** | Turn PRD requirements into tracked issues; guard scope | `skills/Linear-Skills.md` |
| **GitHub** | Branch, commit, open PRs, cross-reference handoff | `skills/Github-Skills.md` |

Read the relevant protocol file before your first call to that MCP in a session.

---

## 3. The workflow (refined pipeline)

Execute phases in order. Each phase has an exit gate that must pass before advancing.

### Phase 0 — Foundation (one-time per project)
- Confirm required MCPs are connected and authorized.
- Confirm this `CLAUDE.md` and the standards files are present at repo root.

### Phase 1 — Discovery & Definition
1. Ingest the app concept.
2. Run research + competitive analysis (web + Mobbin references).
3. Draft the PRD to `standards/PRD-Standard-Framework.md` structure.
4. **Define acceptance criteria** (Given/When/Then) for every Must-Have FR — this is
   the objective "definition of done" for each feature.
5. **Seed the Linear backlog**: convert each FR into an issue with the correct
   `mvp-must-have` / `advanced-phase-2` label and priority (per `skills/Linear-Skills.md`).
- **Gate:** PRD complete, every Must-Have FR has acceptance criteria and a Linear issue.

### Phase 2 — Design
1. Sync design tokens from Figma (spacing, type scale, semantic color vars).
2. Generate the screens required by the PRD, complying with accessibility + heuristics
   as you build (not after).
3. Pull Mobbin benchmarks to ground layout decisions.
4. Generate any needed assets via Higgsfield (2K floor).
5. **Auto-evaluate**: run the heuristic audit and accessibility review; compute the
   Usability Health Score (UHS).
- **Gate:** UHS > 85 and no WCAG AA failures. If it fails, regenerate — do not advance.

### Phase 3 — Build (split into discrete steps)
1. Read approved screens via Figma MCP; map them to the PRD user flows.
2. Generate prototype code using the tech stack named in the PRD.
3. Open a `feature/` branch and PR on GitHub (never push to `main`/`production`).
4. Cross-reference: paste the PR URL into the matching Linear issue and move it to
   "In Review".
- **Gate:** CI passes — lint, tests (≥80% coverage on core flows), automated a11y checks.

### Phase 4 — Validate & Loop
1. Evaluate the build against the Phase 1 acceptance criteria.
2. Distribute for user testing.
3. **Collect feedback → new Linear issues**, then re-enter Phase 1/2 for the next
   iteration. The loop is the point; "distribute" is not the end.

---

## 4. Standards you must always follow

- **PRD:** Structure and scope boundaries per `standards/PRD-Standard-Framework.md`. Enforce the
  MVP vs. Advanced (Phase 2+) split; anything beyond the locked MVP is logged as
  `advanced-phase-2`, not silently built.
- **Heuristics:** Audit every screen against Nielsen's 10 per
  `standards/Heuristic-Evaluation-AI-Guidelines.md`. Report using its audit-log template and the
  UHS scoring formula.
- **Accessibility:** Target **WCAG 2.2 AA** per `standards/ACCESSIBILITY.md` (contrast ≥ 4.5:1
  for normal text, full keyboard navigation; touch targets ≥ 24×24px per SC 2.5.8,
  with 44×44px as the AAA/HIG best-practice bar we hold our own UI to).
- **Icons:** Source all UI icons from **Lucide** (https://lucide.dev, ISC license) — pull any
  relevant icon from there rather than drawing ad-hoc glyphs. Usage rules: **inline the SVG**
  (plugin-iframe/artifact CSPs forbid CDN loads; fetch official sources from
  `https://unpkg.com/lucide-static@latest/icons/<name>.svg` and record the version); keep
  `stroke="currentColor"` so design tokens control color; keep the 24px viewBox and 2px stroke
  for visual consistency; mark decorative icons `aria-hidden` and label the parent control
  instead; **never use emoji as UI glyphs** (they render inconsistently across platforms).

> **Canonical accessibility target: WCAG 2.2 AA.** All standards files
> (`standards/PRD-Standard-Framework.md`, `standards/ACCESSIBILITY.md`,
> `standards/Heuristic-Evaluation-AI-Guidelines.md`) are aligned to 2.2 AA. Do not
> reintroduce 2.1 wording.

---

## 5. Definition of Done

A feature is done only when **all** hold:
- Meets its Given/When/Then acceptance criteria.
- Screens pass the heuristic gate (UHS > 85) and WCAG 2.2 AA — **re-audited on the
  built UI, not only the mockups** (static gates can't see interaction behavior; see
  `standards/evaluations/2026-07-14-sentinel-ui-self-audit.md`).
- Every interactive control has visible hover, pressed, focus, and disabled states, and
  every user action produces a perceivable response within 100ms (state change, spinner,
  or confirmation) — **including actions whose outcome is "no change"**.
- Code is behind a PR that is cross-referenced in its Linear issue.
- CI is green (lint, tests ≥80% core-flow coverage, a11y checks).
- Edge cases handled: empty, loading, and error states exist.

---

## 6. Guardrails

- **Destructive protection:** Never delete branches, overwrite baseline directories, or
  change settings without explicit human text confirmation.
- **Branch safety:** All work happens on `feature/` branches → PR into `development`.
  `main`/`production` is read-only for the agent.
- **Commit transparency:** Every commit message explains *why* and links the tracking ID.
- **Scope guardrail:** On any mid-stream feature addition, search Linear for the existing
  ticket; if it exceeds the MVP boundary, log it as `advanced-phase-2` (Priority 4) and
  tell the user plainly rather than absorbing it into the current cycle.
- **Verify, don't assume:** Confirm MCP connections and file paths before relying on them.
