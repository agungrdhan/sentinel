# MCP Skill Specification: High-Fidelity Design Asset Generation via Higgsfield AI
*Version 1.0 | AI Agent Multi-Engine Generation & Resolution Protocol*

This document defines the protocol for an AI Agent to generate design assets via Higgsfield, enforcing a 2K/4K resolution floor.

## 1. Engines

*   **Primary — GPT Image 2:** contextually rich layouts, marketing assets, interface component design, precise text prompts.
*   **Fallback — Seedream 5.0:** photorealistic textures, deep spatial reasoning, or real-time web grounding. Pivot on timeout/exception, complex micro-textures, or real-time trend prompts.

## 2. Core tools

- `generate_image` — prompt + engine + aspect_ratio + min_quality_target (2K/4K) + hex color constraints.
- `upscale_asset` — enforce 2K/4K when native output falls below target.

## 3. Prompt formatting

*   **Macro composition:** framing, camera model, depth of field, grid rules.
*   **Lighting:** exact hex palettes + natural descriptions.
*   **Geometry:** separate key components from macro-whitespace to keep visual noise low.

## 4. Quality guardrails

1. Native outputs at a minimum of **2K**.
2. If constrained, call `upscale_asset` to reach a verified 2K/4K threshold.
3. Pass precise text layout rules for clean rendering without artifacts.
