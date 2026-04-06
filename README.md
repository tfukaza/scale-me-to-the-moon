# Scale Me to the Moon

A real-time strategy game where you build, scale, and defend backend infrastructure. Think Factorio, but instead of conveyor belts and assembly machines, you're wiring up the backend systems that power the internet.

## What is this?

Players architect backend systems by placing and connecting infrastructure components — servers, databases, caches, load balancers, message queues, and more. Traffic flows through the system as visible dots, and the player must configure routing rules, manage capacity, and respond to scaling challenges.

The game teaches real backend concepts — not by reading about them, but by experiencing the consequences of design decisions in real time.

## Current state

This is a proof of concept demonstrating:

- **Node-based topology** rendered on a PixiJS canvas with draggable nodes, adapter ports, and animated traffic dots
- **Message-passing simulation** where packets are consumed and re-emitted at each node (not persistent across the whole route)
- **Per-connection network adapters** with bandwidth, byte budgets, and full duplex operation
- **Player-configurable routing rules** on server nodes (Factorio-style sorter mechanic)
- **Real data stores** on databases and caches with byte-based capacity and LRU eviction
- **Two demo scenarios**: a simple 4-node blog and a full 18-node microservice architecture
- **Time controls** (pause, 1x, 2x, 4x) and traffic rate slider
- **Packet inspection** (click any dot to see its HTTP method, endpoint, data key, and routing path)

## Tech stack

- **SvelteKit** — web framework
- **PixiJS v8** — WebGL canvas for nodes, edges, and traffic dots
- **Svelte 5** — all UI overlays (HUD, side panels, rule editor, tooltips)
- **TypeScript** — throughout

## Getting started

```
cd app
npm install
npm run dev
```

Open http://localhost:5173

## Project structure

```
├── SPEC.md              # Game specification
├── DESIGN.md            # Design system documentation
├── POC.md               # Proof of concept scope
├── app/
│   ├── src/
│   │   ├── lib/
│   │   │   ├── game/
│   │   │   │   ├── types.ts          # Core types, interfaces, constants
│   │   │   │   ├── simulation.ts     # Game simulation engine
│   │   │   │   └── scenarios/        # Scenario definitions
│   │   │   ├── renderer/
│   │   │   │   └── renderer.ts       # PixiJS rendering
│   │   │   └── ui/                   # Svelte UI components
│   │   └── routes/
│   │       ├── +page.svelte          # Main game page
│   │       └── preview/              # Design system preview
```
