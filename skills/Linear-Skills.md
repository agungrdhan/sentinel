# MCP Skill Specification: Automated Project Management & Backlog Sync via Linear
*Version 1.0 | AI Agent Ticketing & Scope Guardrail Protocol*

This document defines the standard operating protocol for an AI Agent to interface with Linear via the Model Context Protocol (MCP) — translating PRDs into trackable tickets and preventing scope creep.

## 1. Taxonomy

*   **Teams:** high-level group (e.g., `DES`, `ENG`, `QA`).
*   **Labels:** `mvp-must-have` (Phase 1 launch blockers), `advanced-phase-2` (future roadmap), `design-review` (assets needing UI/UX validation).

## 2. Core tools

- `create_issue` / `save_issue` — create a tracking ticket (title, markdown description, team, priority 0–4, labels).
- `update_issue_status` — shift across workflow columns (Todo / In Progress / In Review / Done).
- `search_issues` — audit existing tickets to prevent duplicates.

## 3. PRD-to-Linear ingestion

[Locked PRD] ➜ [Extract FRs] ➜ [Link design tokens & Figma URLs] ➜ [Format with Given/When/Then] ➜ [Create issue]

1. Isolate each Functional Requirement (e.g., `FR-01`).
2. If MVP, attach `mvp-must-have` + high priority; if advanced, tag `advanced-phase-2` + low/medium.
3. Embed the exact Given/When/Then acceptance criteria in the description.

## 4. Scope creep guardrail

If a mid-stream feature exceeds the MVP matrix: flag it, tell the user plainly, and log it as a new `advanced-phase-2` issue (Priority 4) rather than absorbing it into the current cycle.
