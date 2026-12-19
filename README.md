# Scale Me to the Moon

Development version **v0.3**. [Release history](CHANGELOG.md)

A real-time strategy game where you build, scale, and defend backend infrastructure. Think Factorio, but instead of conveyor belts and assembly machines, you're wiring up the backend systems that power the internet.

[Simulation architecture and scenario inventory](docs/game/simulation-engine.md)

[Database gameplay specification](docs/game/blueprint-library.md) · [Try the pipe tutorial preview](http://localhost:5173/preview/blueprint-library) · [Try Disassemble](http://localhost:5173/preview/blueprint-library/disassemble) · [Try the Join experiment](http://localhost:5173/preview/blueprint-library/endpoints)

[Client agents and satisfaction](docs/game/user-system.md) · [Inspect the launch rush](http://localhost:5173/campaign?chapter=kit-service&goal=4) · [Follow a job](http://localhost:5173/preview/blueprint-library/clients) · [Compare newsletters](http://localhost:5173/preview/blueprint-library/newsletter)

## Play Scale Me to the Moon

Choose **Play Tutorial** to practice on the [rocket workshop floor](http://localhost:5173/tutorial). Follow the highlighted control, try a run and trace an empty reply back to its source. Pick any of 20 lessons, including [Local or dedicated](http://localhost:5173/tutorial?lesson=kits/render-farm/2/extra). Practice saves separately from the campaign.

[**Sky prints · Staff**](http://localhost:5173/campaign?chapter=sky-prints&goal=1) follows Rae’s fin drawing from the fiber entrance to PostgreSQL. Wire a server, add a print service, track down stale fins, survive a power cut and fit a launch rush into the rental budget. [Watch the seven-goal playthrough](docs/game/recordings/sky-prints.mp4) or [read the design and measured results](docs/game/scripts/sky-prints.md).

Choose **Play campaign** for [20 long-running scenarios and 95 goals](docs/game/campaign-architecture.md). Start with [Rae’s kit service](http://localhost:5173/campaign?chapter=kit-service). Save a nozzle, collect it from another host and keep the same service working as launch traffic arrives. **Next goal** brings your installation forward. **Scenarios** lets you revisit each design. The browser saves progress on this device.

Try [Assembly shift](http://localhost:5173/campaign?chapter=assembly-shift) to divide ten host slots among workers or [Launch control](http://localhost:5173/campaign?chapter=launch-control) to keep a blueprint service available through power cuts and surges. [Recovery line](http://localhost:5173/campaign?chapter=recovery-line) follows one missing rescue kit from an empty pickup back to a refused save. Earlier [practice boards](http://localhost:5173/campaign?chapter=first-server) retain their separate saves. See the [workshop controls](docs/game/flight-workshop.md).

Try [Eclipse relay](http://localhost:5173/workshops/eclipse-relay), a desktop stress lab with two live cuts and a separate save. [How the 64-building challenge works](docs/game/eclipse-relay.md) · [Cargo register](http://localhost:5173/preview/cargo) · [Fiber bundles](http://localhost:5173/preview/fibers)

### Earlier scenarios

Open **Standalone scenarios** → **New Grad** → **Your first web server** to learn the original newspaper controls. New Grad covers the fundamentals, Junior explores design tradeoffs, and Senior takes you through a full video site. Staff includes capacity planning and three AI system design interviews. Start with Build an AI agent platform, then try Enterprise knowledge assistant and LLM inference platform.

- **Tutorial** scenarios teach a concept through guided steps. In **Catalog launch**, follow a page request, measure launch traffic, and scale the database.
- **Campaign** scenarios ask you to apply what you know. In **The viral blog**, try a guided experiment or start independently. Keep an editor’s corrections visible while serving a crowd, then decide which articles to keep in Redis.

Each scenario has one or more **goals**. Select **Measure** to test your design against the current goal’s **targets**. Each measurement is an attempt. Check the result, adjust your design, and measure again. A practice attempt does not count toward completion.

Choose **Next goal** after passing a goal. Most scenarios carry your design forward. **On call** gives each goal its own board. **Continue scenario** resumes unfinished work. **Restart scenario** opens a completed scenario at goal 1 with the starter board and fresh steps. Previous completion and recent scores are retained locally.

[Junior curriculum and design decisions](docs/game/junior-workshop-design.md) · [Campaign curriculum and authoring](docs/game/campaign.md)

The standalone boards, including Everything Floor and the [Incident lab](docs/game/incident-casebook.md), are temporarily hidden by `standaloneLevelsEnabled` in `app/src/lib/release.ts`. Earlier scenario links that resolve to individual goals still open those goals.

The previous packet simulator is preserved in the [Classic source archive](archive/classic/README.md).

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

The [newspaper tutorial](http://localhost:5173/tutorial/news) exposes native WebMCP play tools on the active tab. The title screen exposes discovery and navigation tools. Agent actions update the visible game and use its normal saves.

1. In Chrome 158 or newer, enable `chrome://flags/#enable-webmcp-testing` and relaunch Chrome.
2. Open the local game in a WebMCP-capable browser agent. To try the tools yourself, open **DevTools → Application → WebMCP**.
3. Call `moon_get_state` for the current objective. From the main menu, use `moon_open_mode` with `tutorial` to open the newspaper lesson or `factory` to open the Scenarios desk. [Chrome DevTools WebMCP guide](https://developer.chrome.com/docs/devtools/application/webmcp)

`moon_inspect` reads topology, traces, scorecards, and mode-specific details. `moon_build` applies up to 12 ordered edits. `moon_configure` changes settings, `moon_play` runs actions such as factory measurements (`measure`) and incident drills, and `moon_advance` pauses and advances 1–60 simulated seconds. A rejected build edit reports its zero-based index and the edits already applied.

On a fresh newspaper board, this `moon_build` input places the app server at the suggested spot and wires it to the fiber handoff.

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
