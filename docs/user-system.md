# User Agent System — Specification (draft)

> Status: draft for review. Behavior-level only; no implementation details.

## Purpose

Simulated users are the source of demand in the game. They generate the workload the player's infrastructure must serve. Each user is an autonomous agent with goals and feelings — closer to a Tycoon-game guest than a load-test script.

The system must:

- Generate believable, varied workload that stresses infrastructure in legible ways.
- Make individual experience inspectable — any agent can be opened to see what they did and how it went.
- Produce a clear game score from aggregate satisfaction.
- Stay fully generic. Adding a new domain (livestreaming, e-commerce, multiplayer) should be a scenario change, not an engine change.

## Concepts

### Agent

An individual simulated user. Each agent has:

- An **identity** — unique id and display name.
- A **role** — the category of user they belong to.
- A **state** — per-role memory: who they follow, what they own, what they're trying to do right now.
- A **satisfaction level** — a continuous 0–100 score that drifts based on experience.
- An **activity rhythm** — when they next want to act.

Agents are first-class. Players can click on one and see who they are, what flow they're running, and how their last few actions went.

### Role

A category of agent. "Reader", "Poster", "Streamer", "Viewer" are all roles. A role defines:

- How many agents of this kind exist.
- How often they act (their traffic rhythm).
- What they want to do (the set of flows they can run).
- How they choose which flow to run next.
- How they're set up at spawn.

Roles are scenario-defined. The engine knows roles exist but knows nothing about specific ones.

### Flow

A named multi-step plan an agent executes when they decide to act. Each step sends a request into the infrastructure and waits for a response. Later steps can use data from earlier responses. Examples:

- "Read a blogger's feed" → fetch feed → fetch one of the returned posts.
- "Upload a post" → POST the post.
- "Watch a stream" → fetch manifest → fetch segments repeatedly.

A flow can succeed, fail outright (a step times out), or partially fail (succeeded but slow, or returned wrong data).

### World

The shared content state that lives outside any single agent. The world is what makes agents *related* rather than independent traffic generators:

- Blog world: bloggers exist, posts get published under them, readers follow some of them.
- Livestream world: streamers own channels, channels go live, viewers subscribe.

Roles read from and write to the world via hooks (e.g., "on spawn, follow 5 random bloggers"; "on successful POST, register a new post in the world"). The engine treats the world opaquely.

### Outcome & Satisfaction

When a flow completes, the engine reports raw telemetry to the scenario: per-step latencies, completion status (succeeded / timed out / dropped), and the response data each step received. The scenario decides what this means for the agent.

Different domains demand fundamentally different satisfaction models:

- **Blog** is mostly boolean — did the fetch succeed? was it the right post? did the feed have anything in it? Satisfaction moves in discrete steps as flows pass or fail.
- **Streaming** is gradient — how laggy was each segment? how often did the stream stall? what was the average time-to-first-segment? Satisfaction tracks continuous quality, not pass/fail.
- **E-commerce** is mixed — checkout completion is boolean (did the purchase go through?) but browsing latency is continuous (slow product pages compound into abandonment).

Because of this, satisfaction math, scoring, decay rules, and churn thresholds all live in scenario code. The engine provides the raw signal; the scenario interprets it.

The aggregate "game score" surfaced to the player is also scenario-defined — average satisfaction is one option, but a streaming scenario might prefer "% of stream time without stalls" and an e-commerce scenario might prefer "completed transactions per minute."

## Behavior

### Agent tick

On every simulation tick, an agent does one of three things:

1. **Advancing a flow.** If a request is in flight, wait. If the response just arrived, evaluate the step, then either start the next step or finish the flow.
2. **Counting down to next action.** Spawn timer ticks toward zero.
3. **Picking a new flow.** Spawn timer hit zero — choose a flow (per the role's selector) and start it.

### Flow execution

1. Run the flow's start hook (set up any per-run state — e.g., pick a target).
2. For each step in order:
   - Build the request from the step's spec, the agent's state, and prior responses.
   - Send it into the network.
   - Wait for the response (or timeout).
   - Evaluate the step's success criteria.
   - If unrecoverable, abort the flow with an outcome.
   - Otherwise store the response and continue.
3. Run the flow's complete hook (write back to the world if needed — e.g., a poster's new post becomes part of the world).
4. Apply the satisfaction delta.

### Flow selection

The role decides how its agents pick what to do next. v1 needs only one mode:

- **Weighted random** — each idle tick, roll the dice over the role's flow weights.

Later modes (state machine, world-driven) can be added without changing the engine surface.

### Outcome reporting (engine)

When a flow finishes (success or failure), the engine fires the flow's complete hook with raw telemetry:

- Total flow latency.
- Per-step latency and completion status.
- Per-step response data.
- Whether any step timed out, was dropped, or errored.

The engine does not interpret these signals. It just delivers them.

### Satisfaction & scoring (scenario)

The scenario's flow-complete hook reads the telemetry and updates the agent however it sees fit. Different scenarios will adopt very different shapes:

- **Discrete (blog-style)**: maintain a satisfaction number; on each completed flow, add a fixed delta based on whether the flow succeeded, was slow, or failed.
- **Continuous (streaming-style)**: maintain a rolling quality metric (e.g., last-30-seconds buffer ratio, average segment latency); update it incrementally per step.
- **Counter-based (e-commerce-style)**: track number of successful purchases vs. abandoned carts; satisfaction is derived from the ratio.

The scenario also decides:

- Whether and how satisfaction decays over time.
- How the agent's current state modulates their activity rhythm (e.g., unhappy users act less; users mid-stream act *more* per tick to fetch segments).
- When to mark an agent as "churned" and stop them acting.
- How per-agent state aggregates into the player-facing score.

### Spawn order

Agents that *produce* world content spawn before agents that *consume* it. A reader can't follow bloggers that don't exist yet; a viewer can't watch a stream that hasn't gone live.

### Lifecycle phases & bootstrap

Many scenarios require agents to complete onboarding before they can do anything productive. The canonical case is authentication: a backend won't accept any real request until the user has registered and logged in. Other examples: an e-commerce buyer confirming an email, a streamer claiming a stream key, a multiplayer client joining a lobby.

The engine supports this via a per-role **bootstrap** — an ordered sequence of flows that must complete successfully before normal flow selection begins. Bootstrap flows are just regular flows tagged as "must run first." Nothing about flow execution mechanics changes; only the agent's state machine knows about phases.

Lifecycle states (engine-managed):

- **Onboarding** — running bootstrap flows in order. Normal flow selection is disabled.
- **Active** — bootstrap completed; the role's selector picks among normal flows.
- **Re-onboarding** — the agent's session was lost (e.g., token expired, an authenticated request returned 401). Re-runs a *subset* of bootstrap (the scenario decides which steps are repeatable; e.g., login is repeatable, registration is not).
- **Churned** — bootstrap failed too many times, or normal flows have driven satisfaction below the threshold. Agent stops acting.

The scenario decides:

- Which flows are bootstrap, and in what order.
- Which bootstrap flows are repeatable for re-onboarding (vs. one-time-per-agent).
- What event triggers re-onboarding (e.g., a flow aborted with an "unauthorized" outcome).
- What the failure-and-retry policy is for bootstrap (retries, backoff, churn threshold).

### Spawn ramp-up

Agents do not all spawn simultaneously. The scenario specifies a ramp-up window (e.g., 30 game seconds) over which the population is introduced. This keeps the load on bootstrap endpoints (registration, login) realistic — a slow trickle in, then steady state — rather than a thundering herd at t=0.

## Engine vs scenario boundary

| Concern                                                | Engine | Scenario |
| ------------------------------------------------------ | :----: | :------: |
| Agent tick loop                                        |   ✓    |          |
| Flow execution mechanics (request building, response) |   ✓    |          |
| Spawn timing & instance lifecycle                      |   ✓    |          |
| Raw outcome reporting (latency, step status)           |   ✓    |          |
| Satisfaction math                                      |        |    ✓     |
| Outcome interpretation                                 |        |    ✓     |
| Activity modulation (how state affects rhythm)         |        |    ✓     |
| Churn rules and thresholds                             |        |    ✓     |
| Game scoring                                           |        |    ✓     |
| Role definitions                                       |        |    ✓     |
| Flow definitions (steps, expectations)                 |        |    ✓     |
| World contents and rules                               |        |    ✓     |
| Hook functions (spawn, start, complete, expect)        |        |    ✓     |
| Endpoint mapping                                       |        |    ✓     |

The engine has zero knowledge of bloggers, posts, channels, products, users-by-name. It only sees agents, roles, flows, world (opaque).

## Litmus tests

The design passes if all of these are scenario-only changes:

1. **Blog**: readers follow 3–7 bloggers; prefer reading to searching 70/30; posters publish on a steady cadence.
2. **Livestream**: viewers watch live channels; idle if none are live; streamers go live for ~10-minute sessions.
3. **E-commerce**: buyers browse, sometimes purchase a previously-viewed product; sellers list new products occasionally.
4. **Mixed satisfaction shapes**: the blog scenario uses a discrete pass/fail satisfaction model; the streaming scenario uses a continuous quality metric; the e-commerce scenario uses a counter-based model. All three coexist without engine changes.

If any of these forces a change to engine code, an abstraction has leaked.

## Open questions

1. **Correctness outcomes (`incorrect`)** — are these in v1, or do we ship with success/slow/failed only and add correctness later when the simulation can actually carry "this response is for blogger X" through packet metadata?
2. **Per-agent inspection UI** — which surface? A new sidebar list? Click-to-inspect on the HUD?
3. **Does the simulation tag packets with role/agent ID for stats**, or do we look that up from `RequestTracker` on the way out?
4. **Churn visualization** — do churned agents disappear from the world, or stay visible in a "left" state?
5. **Scenario lifecycle** — does the simulation reset world+agents on scenario switch, or migrate?
