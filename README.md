# Scale Me to the Moon

Development version **v0.3**. [Release history](CHANGELOG.md)

A factory game about backend systems. You run a rocket parts service on a lunar launch platform: place servers, databases, caches and queues, cable them together, and program each server by laying modules on its deck. Requests arrive as light in the fibers and trays on the belts, and everything you see is what the simulation did.

## Play

Choose a level from the campaign. A level is a running service: it starts when it opens and never ends. Build while it runs. You win by keeping every promise (uptime, reply time, fresh answers, profit) for an unbroken stretch, through the bursts and outages on its timeline.

The campaign has four ranks: New Grad, Junior, Senior and Staff. See [the curriculum](docs/game/curriculum.md).

## Getting started

```
cd app
npm install
npm run dev
```

Open http://localhost:5173

```
npm run check   # compile budget, dead source, types
npm test        # engine and rendering contracts
npm run build
```

## How it is built

SvelteKit, Svelte 5 and TypeScript. The floor is a 2D canvas; menus, windows and tooltips are Svelte.

| Folder | Holds |
| --- | --- |
| `app/src/lib/game` | The simulation: clock, stations, resources, placeables, the live service and its meters |
| `app/src/lib/floor` | Drawing: camera, buildings, cables, the module deck and its trays |
| `app/src/lib/ui` | The window kit, the campaign floor's panels and the menu |
| `app/src/lib/campaign` | Levels as data |
| `app/src/routes` | The main menu and `/campaign` |
| `tools/art`, `tools/audio` | Sources and bake scripts for sprites and sound |

Every level runs on one engine, plays from one record and is drawn by one painter. [The simulation engine](docs/game/simulation-engine.md) describes the parts and how to add to them. [AGENTS.md](AGENTS.md) holds the conventions.
