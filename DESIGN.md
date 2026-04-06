# Scale Me to the Moon: Design System

## Philosophy

**Function over form.** Every visual element exists to communicate information or enable interaction. If something is purely decorative, it's cut. The interface should feel like a well-built tool — professional, precise, and quietly confident. No gratuitous animation, no ornamentation, no visual noise.

**Flat and clean.** We avoid drop shadows, gradients, and layered depth cues. Hierarchy is established through spacing, borders, typography weight, and color — not elevation. This keeps the interface feeling technical and direct, like a blueprint or engineering diagram.

**Professional yet techy.** The aesthetic sits between a modern productivity tool and a systems engineering dashboard. It should feel approachable enough that a non-engineer could navigate it, but technical enough that a backend engineer would feel at home. Think: a well-designed monitoring tool, not a consumer app.

**The canvas is the star.** The node-based topology view with flowing traffic dots is the core visual experience. The surrounding UI (menus, panels, metrics) should support and frame it without competing for attention. The UI is the instrument panel; the canvas is the cockpit window.

**Hybrid rendering.** Graphics-intensive elements — nodes, edges, traffic dots, and all canvas interactions — are rendered via PixiJS on a WebGL canvas. Everything else — HUD status bars, cards, menus, dashboards, config panels, alerts — is standard Svelte components overlaid on top of the canvas. This keeps the rendering performant where it matters (thousands of dots) while making UI elements easy to build, style, and maintain with regular HTML/CSS.

**Information density without clutter.** Backend systems have a lot of state. We show it — connection counts, latencies, queue depths — but organize it so the player can scan quickly. Monospace labels, compact metric layouts, status badges with color coding. Density is fine; confusion is not.

---

## Typography

Two typefaces, divided by a simple rule: **short bursts of text vs. sentences**.

**Space Mono** — used for headings, labels, metrics, node names, icon labels, status text, and anything that's a short identifier or value. This is the "voice of the infrastructure." If it could fit on a dashboard widget or a diagram label, it's Space Mono.

**Geist** — used for body text, descriptions, explanations, and any UI copy that forms sentences or paragraphs. If you're reading it rather than scanning it, it's Geist. Clean, legible, neutral sans-serif.

| Role | Font | Size | Weight |
|------|------|------|--------|
| Page / Section Headings | Space Mono | 20px / 15px | 400 (regular) |
| Labels (uppercase, compact) | Space Mono | 11px | 400 |
| Metric Values | Space Mono | 18px | 400 |
| Code / Data values | Space Mono | 12px | 400 |
| Body text, descriptions | Geist | 13px | 400 |
| Buttons | Geist | 13px | 500 |

---

## Color Palette

Light background. Color is used sparingly and purposefully — to indicate status, categorize traffic, or draw attention to something that needs it. The base UI is mostly neutral.

### Base

- **Background** `#ffffff` — canvas and page background
- **Surface** `#f6f8fa` — cards, panels, metric bars
- **Border** `#d1d9e0` — all borders and dividers
- **Primary** `#1b2332` — near-black with a hint of blue. Buttons, focused borders, active selections, toggle on-state. The dominant interactive color is monochrome, not a bright accent.
- **Primary Hover** `#2b3545` — slightly lighter for hover states

### Text

- **Primary** `#1b2332` — headings, values, important content
- **Secondary** `#656d76` — labels, descriptions, secondary info
- **Dim** `#8b949e` — timestamps, placeholders, disabled text

### Accents

A tight palette — four colors only. Each has a lighter background variant for badges and alerts. Accents are reserved strictly for status and categorization; they never appear in the base chrome.

- **Blue** `#0969da` — info states, links, primary data
- **Green** `#2da44e` — healthy, success, uptime
- **Orange** `#e16f24` — warnings, stressed states
- **Red** `#e5534b` — errors, outages, critical alerts

### Request Dot Colors

- Login: `#0969da` (blue)
- View Profile: `#2da44e` (green)
- Upload Post: `#e16f24` (orange)
- View Blog: `#1b2332` (primary/dark)

---

## Layout & Spacing

Consistent spacing scale: 4 / 8 / 12 / 16 / 24 / 32px.

Border radius is kept small and uniform: 4px for small elements, 6px for inputs/buttons, 8px for cards/panels. Nothing is excessively rounded.

---

## Flatness

No box shadows anywhere. Elevation is not used as a visual pattern. Depth is communicated through:

- **Borders** — 1px solid lines in the border color
- **Background fills** — surface vs. background distinction
- **Spacing** — white space separates groups and layers

The one exception is tooltips, which use an inverted dark background (`#1f2328`) to visually separate them from the light UI. This is a functional inversion, not decorative depth.

---

## Icons

Lucide icons throughout — monoline, geometric, consistent 1.5px stroke weight. Icons are secondary to text; they help with quick recognition but never carry meaning alone. Rendered in text-secondary color by default, text-primary on hover.

---

## Node-Based UI (Canvas)

The topology canvas is the centerpiece of the game. While it's rendered via PixiJS (not Svelte/DOM), it follows the same design language.

### Nodes

Nodes are rounded rectangles with a 1px border. White fill, border color matches the system border. Each node displays:
- An icon (top-left or centered) identifying the component type
- A label in Space Mono
- A compact stats line below (e.g., "24 conn · 45ms")

When a node has active traffic flowing through it, the border color shifts to its accent color (blue for gateway, green for server). When a node is stressed or overloaded, the border turns orange or red. Selected nodes use the primary border.

### Edges

Edges are clean straight lines (or gentle curves for readability when nodes aren't aligned). Default color matches the border color. Edges carrying traffic are slightly emphasized.

### Traffic Dots

Small filled circles (~3px radius) traveling along edges. **All dots are uniform black** (`--text-primary`). There is no color differentiation by default — the player sees undifferentiated traffic flowing through the system. This is intentional: the player must build observability tools to inspect and categorize what kind of traffic is flowing. Until they do, it's just dots.

Forward traffic (request) flows on one side of the line, return traffic (response) flows on the other, so bidirectional flow is visually clear without overlapping.

### Canvas Background

The canvas uses a subtle dotted grid background — small gray dots spaced ~20px apart. This gives the canvas a blueprint/graph-paper feel and helps the player gauge spacing and alignment when placing nodes.

### Selection & Interaction

Clicking a node selects it — indicated by the border becoming the active/accent color. A selected node opens a config panel in the sidebar (Svelte DOM, not canvas). Nodes are draggable. Hovering over a traffic dot shows a tooltip with request metadata.

---

## Transitions

All interactive state changes are 150ms ease. No spring physics, no bounce, no overshoot. Snappy and precise. The canvas runs at 60fps for smooth dot animation, but the surrounding UI doesn't animate unless something changes state.

---

## What We Don't Do

- No gradients
- No box shadows
- No rounded-to-a-circle buttons or elements
- No emoji in the UI
- No decorative illustrations
- No skeleton loaders or shimmer effects
- No dark theme (for now)
