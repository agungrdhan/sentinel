# Sentinel

A Figma plugin that scores a selected screen for **design-system consistency**,
**WCAG 2.2 accessibility**, and **Nielsen's 10 usability heuristics**, with actionable
recommendations. A friendly guardrail for designers.

Built with the vibe-code-framework — `CLAUDE.md`, `standards/`, and `skills/` in this repo
define the operating standards the AI agent must follow.

## Status
- Phase 1 (PRD + backlog) — see `PRD.md`, Linear team AGU (AGU-5…AGU-14)
- Phase 2 (design tokens + screens) — see `design/`
- Phase 3 (build) — start here: `PHASE-3-KICKOFF.md`

## Stack
TypeScript + Figma Plugin API (main thread) · React iframe UI styled with `design/tokens.css`.

## Layout
```
CLAUDE.md · standards/ · skills/   framework (standards the agent follows)
PRD.md                             product requirements
design/                            tokens.css, tokens.md, mockups.html
PHASE-3-KICKOFF.md                 how to start the build in Claude Code
manifest.json                      Figma plugin manifest
src/core/                          pure scan/scoring logic (unit-tested)
src/main.ts                        plugin main thread (Figma API)
src/ui/                            React iframe UI (design/tokens.css)
```

## Development
```
npm install
npm run build          # bundle dist/main.js + dist/ui.html
npm run watch          # rebuild on change
npm run test:coverage  # vitest, 80% gate on src/core
npm run lint           # eslint
npm run typecheck      # tsc --noEmit
```
Load in Figma: Plugins → Development → Import plugin from manifest… → `manifest.json`.
