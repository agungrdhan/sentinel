# MCP Skill Specification: Automated Repository Operations & Asset Management via GitHub
*Version 1.0 | AI Agent Version Control & Technical Handover Protocol*

This document defines the standardized operating protocol for an AI Agent to interface with GitHub repositories using the Model Context Protocol (MCP).

## 1. Branching Strategy

*   `main` / `production`: Pinned, read-only. The agent must *never* push updates directly here.
*   `development`: The staging branch where active additions merge.
*   `feature/` branches: Dynamic workspaces created for isolated features (e.g., `feature/login-ui-tokens`).

## 2. Core tools

- `create_branch` — instantiate an isolated feature branch from a baseline.
- `create_or_update_file` / `push_files` — write files with a clear commit message.
- `get_file_contents` — read repository files.
- `create_pull_request` — open a PR from a feature branch into `development`.

## 3. Deployment pipeline

[State finalized] ➜ [Identify repo + paths] ➜ [Create feature branch] ➜ [Write files] ➜ [Open PR]

1. **Branch isolation:** never operate on a protected branch.
2. **File sync:** commit with a message detailing *why* the change was made.
3. **Review init:** open a PR so changes are ready for integration/review.

## 4. Guardrails

*   **Destructive protection:** never delete branches or overwrite baselines without explicit human confirmation.
*   **Commit transparency:** every commit message links the active tracking ID (e.g., a Linear issue).
