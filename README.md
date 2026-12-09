# Scale Me to the Moon

A real-time strategy game where you build, scale, and defend backend infrastructure. Think Factorio, but instead of conveyor belts and assembly machines, you're wiring up the backend systems that power the internet.

## Play the factory

The workspace opens with a running publishing service. Place machines, change connections, and inspect requests as traffic passes through the network. Run a one-minute contract trial to see how the factory handles a surge. The results show deadline performance, author freshness, and hourly cost.

- **The viral blog** sends most reads to one post. Try a cache, a bigger primary, or a read replica. Select the clients to publish an edit and see which version comes back.
- **Catalog launch** shares the publishing equipment and spreads reads across 1,600 products. Open Contracts to switch workloads.
- **Premiere night** gives eight filmmakers access to a shared render farm. Choose a worker count and scheduling policy, then check which previews and HD renditions are available at opening.

Open **Sandbox** to grow an everything app. Start with a public feed and 250 active users. Launch the marketplace, video and links whenever your backend can handle the extra traffic. Every minute features one of the six workloads. Successful reads generate clicks, and the services share compute. Reliable service attracts users while missed requests and unfinished work cause churn. The first milestone is 10,000 active users with all four services live. Play continues afterward.

The sandbox rolls incidents on its own clock. Larger audiences and installations shorten the time between failures. An app can crash, a database can slow down, the reporting store can go offline, or a router can lose one link. Select a failed connection to inspect its endpoints. Try **World settings → Trip a router port** with accepted work in the buffer. New visitors can lose access while private workers drain the backlog. Then choose **Cut a reporting link** and watch clicks accumulate until the connection recovers or a reporting mirror takes over. The link visitor needs a redirect in the arrival second. The advertiser needs that click counted by the end of its originating wave. Jobs, buffers, equipment, audience and active incidents survive browser reloads in the sandbox’s own local save.

The sandbox **Operations bench** samples visitors and lets you pin the next click, follow its redirect and delivery, and inspect late settlement in the original wave. Inspect a network link to tune bandwidth or send-buffer space. The campaign comparison replays the same burst through three designs. The database pool view shows occupied connections, queueing and timeouts. Audience tracks each cohort’s satisfaction across waves and its effect on growth.

The advanced contracts add **Orbital relay** (app-server outage), **Archive night** (primary storage slowdown), and **Clickstream relay** (reporting-store outage). Open Contracts to choose a drill. Each offers a reproducible incident and an eight-forecast stress test. See [Advanced contracts and incidents](docs/game/incident-design.md) for the mechanics, tuning experiments, and planned levels.

Open **Contracts → Real-world outage scenarios** to play the [Incident lab](docs/game/incident-casebook.md). Replay the Facebook backbone, Amazon S3 index and Amazon Kinesis shard-map incidents as feed, photo storage and click aggregation contracts. The **Photo wire** compound drill connects the feed’s public ingress to the photo store while staff upload over a private path. Each contract declares its components, incident clocks, customer promises and budget in a [scenario recipe](docs/game/incident-casebook.md#authoring-a-scenario). The same incident families can occur in an endless world after it reaches 1,000 active users, or immediately from World settings.

A trial can be paused and rewired. Replay an edited design against the full forecast before claiming a contract. Deploy its equipment to the live service or return to the previous layout. The browser saves live layouts and contract results locally.

The original packet simulator is available at `/classic` and the system design reference at `/guide`.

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
