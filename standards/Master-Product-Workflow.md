# Master Workflow Protocol: Autonomous Product Creation Architecture
*Version 1.0 | Core AI Agent Pipeline Blueprint*

This document serves as the absolute sequence blueprint for the AI Agent to execute product management, design auditing, prototyping, and engineering handovers.

---

## 1. Sequence Phase Execution Matrix

The AI Agent must execute tasks in the exact sequential order defined below, utilizing the active MCP connections requested.

### Phase 1: Context Ingestion & Requirement Definition
1.  **Ingest Concept:** Receive high-level application concept descriptions from the user.
2.  **Execute Research:** Invoke external search tools and research engines to compile a comprehensive competitive analysis report.
3.  **Draft PRD:** Generate a structured requirement document matching the structural criteria inside `PRD-Standard-Framework.md`.

### Phase 2: Design Alignment & Screen Synthesis
1.  **Token Synchronization:** Prior to layout rendering, use the Figma MCP to read and sync all global design system tokens (spacing, typography scales, semantic hex variables).
2.  **Screen Generation:** Draft the visual UI frames required by the PRD. The agent must continuously audit layouts against:
    *   `ACCESSIBILITY.md` (WCAG 2.2 AA compliance parameters)
    *   `Heuristic-Evaluation-AI-Guidelines.md` (Jakob Nielsen's 10 Framework)
3.  **Pull Visual Benchmarks:** Invoke `mobbin_mcp` to ground layout decisions in production-grade reference flows.
4.  **Synthesize Media:** Invoke `higgsfield_mcp` using the primary `gpt_image_2` engine to create 2K structural graphical assets.

### Phase 3: Automated Auditing & Quality Gates
1.  **Inspect Renders:** Re-read generated screen states via multi-modal vision models and Figma layer JSON properties.
2.  **Calculate Usability Score:** Execute the mathematical scoring algorithm from the Heuristic framework. If layout errors exceed the threshold, perform a corrective design cycle before advancing.

### Phase 4: Prototyping & Technical Handover Protocol
1.  **Flow Implementation:** Link the approved screens into an interactive web/mobile prototype utilizing the specific engineering stack requested in the PRD.
2.  **Version Control Routing:** Open a dynamic feature branch via `github_mcp` and push the clean code assets, initiating a structural **Pull Request (PR)**[cite: 2].
3.  **Cross-Platform Sync:** Open the corresponding feature task item using `linear_mcp`[cite: 1]. Shift the status column to "Ready for Review/Done" and inject the GitHub PR URL directly into the issue description comments to close the technical handover loop[cite: 1, 2].

### Phase 5: Deployment & Validation Loop
1.  **Evaluate Prototype:** Run a final automated end-to-end check on the functional environment.
2.  **User Test Ready:** Compile the final distribution packages and feedback collection pipelines for human user groups.
