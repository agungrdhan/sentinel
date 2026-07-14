# MCP Skill Specification: Automated UX Reference Collection & Pattern Mapping via Mobbin
*Version 1.0 | AI Agent Tooling & Reference Standardization Protocol*

This document outlines the protocol for an AI Agent to pull real-world production references from Mobbin to ground UI/UX recommendations.

## 1. Taxonomy

*   **Categories:** platform types (`iOS`, `Android`, `Web`).
*   **Patterns:** functional blocks (`Onboarding`, `Settings`, `Paywall`, `Checkout`, `Dashboards`, `Empty States`).
*   **Elements:** micro-components (`Buttons`, `Search Inputs`, `Cards`, `Modals`).

## 2. Core tools

- `search_screens` / `search_flows` / `search_sections` — query Mobbin with natural language; each result carries a canonical `mobbin_url` to cite.

## 3. Reference extraction

[PRD/request] ➜ [Extract flow intent] ➜ [Query Mobbin] ➜ [Analyze references] ➜ [Map design logic] ➜ [Output recommendation]

1. Analyze the active feature requirement.
2. Query industry leaders in that vertical/aesthetic.
3. Look past brand coloring to structural choices (primary action placement, accelerators, validation states).
4. Combine references with the internal design tokens to build the suggestion.

## 4. Output

Always cite each referenced screen as a markdown link to its `mobbin_url` so the user can open it.
