# Sentinel — Token Usage & Contrast Rules (Dark Theme)

Base font **Inter**. Source of truth: `tokens.css`. Every pairing below is verified
against **WCAG 2.2 AA** (normal text ≥ 4.5:1). Do not introduce pairings outside these rules.

## Surfaces (dark, green-tinted)

| Role | Token | Hex |
| :--- | :--- | :--- |
| App background | `--color-bg` | `#0A130D` |
| Card surface | `--color-surface` | `#12211A` |
| Elevated / hover | `--color-elevated` | `#17291D` |
| Brand surface | `--color-brand-surface` | `#0E3917` |
| Border | `--color-border` | `#2A3A30` |

## Text & accent (verified on dark)

- White `#F0F0F0` — 16.6:1 on bg (primary text)
- Muted `#A7B3A2` — 8.6:1 on bg (secondary text)
- Sage `#B3CE8C` **as text** — 10.9:1 on bg (labels, links, accents; fine on dark)
- Black `#101010` on Sage fill — 11.0:1 (badges/CTA use sage bg + black text)
- Never white text on a sage fill (1.5:1)

## Buttons (dark)

- **Primary CTA:** sage bg + black text (`Test Connection`, `Evaluate`, `Continue`).
- **Secondary:** dark-green bg + white text.
- **Ghost:** transparent + sage text; visible focus ring (`--color-focus` = sage, 2px + 2px offset).

## Score → color bands

Consistency %, Accessibility %, Heuristic UHS:

- **≥ 85** → `--color-success` `#7BC98D` (meets the framework gate)
- **60–84** → `--color-warning` `#E8B45C`
- **< 60** → `--color-danger` `#F0796B`

Badges use the translucent tint with the matching status text.

## Accessibility musts (the plugin's own UI)

- Interactive targets ≥ 44×44px (`--tap-min`).
- Keyboard-reachable with a visible sage focus ring.
- Never rely on color alone for score meaning — pair with a label/icon.
