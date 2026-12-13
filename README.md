# Scale Me to the Moon

Current release **v0.1.1**. [Release history](CHANGELOG.md)

A real-time strategy game where you build, scale, and defend backend infrastructure. Think Factorio, but instead of conveyor belts and assembly machines, you're wiring up the backend systems that power the internet.

[Simulation architecture and scenario inventory](docs/game/simulation-engine.md)

## Play the factory

Choose **Scenarios** to pick a challenge. The brief and the play screen show what it takes to win. Press **Measure** to run the current design against the scenario workload, watch the goal bars against their target markers, and see the final score. Make a change and measure again. The game menu has optional hints, live playback controls, and statistics. **Play Tutorial** teaches building and wiring from the first machine.

- **The viral blog** sends most reads to one post. Measure a 30-second surge, wire a cache, and see how many reads now meet the 200 ms deadline.
- **Catalog launch** spreads reads across 1,600 products. Measure the starting design, inspect the primary database, and compare the effect of extra capacity and its hourly cost.
- **Premiere night** asks for eight playable previews in six seconds. Change the workers or scheduling policy and measure what is ready at opening.

Under **Scenarios → New Grad**, choose one of twelve chapters to open its goal brief. Each of the 28 goals has a short lesson with a measured example before building. Each chapter keeps one installation across its goals. Once the last unfinished goal passes, the result takes you back to Scenarios. Every chapter offers the same sixteen tools. Machine inspectors show the controls for the active goal. The **Junior** tab offers nine chapters with 21 graded goals. Each worked lesson leads into an open design challenge on the chapter’s installation. Follow a printed poster URL, poll an upload receipt, or trace a bid across the closing bell. [Junior curriculum and design decisions](docs/game/junior-workshop-design.md) Senior and Staff are marked **Coming soon**. [Campaign curriculum and authoring](docs/game/campaign.md)

Open a scenario’s **Scorecard** to compare recent attempts. It keeps the workload and applied settings with the results. Alongside the scenario’s customer promises, it shows cost, delivered replies, observed uptime, response times, and data quality where those are measured. On the Everything Floor, **Compare designs** starts a paired checkpoint, and **Save and end comparison** archives the measured interval.

The current release focuses on Play Tutorial and the ranked workshops. The standalone boards, including Everything Floor and the [Incident lab](docs/game/incident-casebook.md), are temporarily hidden by `standaloneLevelsEnabled` in `app/src/lib/release.ts`. Earlier scenario links that resolve to workshop goals still open those goals.

Continue restores the live factory clock, surge progress, published records, equipment, and contract results from a local save. Each factory contract keeps its own checkpoint. Continue restores queued work and resident caches from live checkpoints. Time advances only while playing.

The system design concepts are taught within the workshops. The previous packet simulator is preserved in the [Classic source archive](archive/classic/README.md).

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

## Play with a browser agent

Play Tutorial exposes native WebMCP play tools on the active tab. The title screen exposes discovery and navigation tools. Agent actions update the visible game and use its normal saves.

1. In Chrome 158 or newer, enable `chrome://flags/#enable-webmcp-testing` and relaunch Chrome.
2. Open the local game in a WebMCP-capable browser agent. To try the tools yourself, open **DevTools → Application → WebMCP**.
3. Call `moon_get_state` for the current objective. From the main menu, use `moon_open_mode` with `tutorial` to play or `factory` to open the Scenarios desk. [Chrome DevTools WebMCP guide](https://developer.chrome.com/docs/devtools/application/webmcp)

`moon_inspect` reads topology, traces, scorecards, and mode-specific details. `moon_build` applies up to 12 ordered edits. `moon_configure` changes settings, `moon_play` runs actions such as factory measurements (`measure`) and incident drills, and `moon_advance` pauses and advances 1–60 simulated seconds. A rejected build edit reports its zero-based index and the edits already applied.

On a fresh Tutorial board, this `moon_build` input places the app server at the suggested spot and wires it to the fiber handoff.

```json
{
  "edits": [
    { "action": "place", "kind": "app", "as": "app" },
    { "action": "wire", "from": "clients", "to": "$app" }
  ]
}
```

## Project structure

- `app/src/lib/game` contains the common simulation clock, events and reply delivery.
- `app/src/lib/factory`, `campaign` and `redundancy` contain the equipment, workloads and scenarios.
- `app/src/routes` contains the title screen, tutorial, playable sessions and guide.
- `archive/classic` stores the retired simulator source.
