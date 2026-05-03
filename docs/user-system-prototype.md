# User Agent System — Prototype Spec

> Status: spec for an isolated proof-of-concept page. Companion to `user-system.md` and `user-system-blog.md`.

## Purpose

A standalone preview page that exercises the user agent system end-to-end against a mock backend that always succeeds instantly. The point is to validate agent behavior — do agents register, log in, follow bloggers, post, search, read, churn? — without any infrastructure variables in the way.

This is **not** the real game. There is no PixiJS canvas, no network simulation, no compute model, no node graph. It is a debugging surface for the agent system in isolation.

## Architecture

Four pieces, in a strict one-way chain.

```
PrototypePage (Svelte route)
   │  steps the simulation, renders state
   ▼
AgentSimulation
   │  ticks agents, advances their flows
   ▼
Frontend (button surface)
   │  one method per "button" the user can click
   ▼
MockBackend
      stores everything in memory; always succeeds instantly
```

Agents only ever call the Frontend. The Frontend only ever calls the MockBackend. There is no PixiJS, no DOM event plumbing, no async network — every "click" is a synchronous method call.

## Frontend (button surface)

This is the central new concept. The Frontend is a single class that represents the blog platform's client app from the user's perspective. Agents only ever interact with the platform by **clicking buttons** the Frontend exposes. They have no knowledge of how the platform works underneath.

In the real game, the player's job will be to wire each button to a network request of their own design — which server node does the click hit, what payload does it send, how is the response routed back. In the prototype, this layer is collapsed: the button just calls into the MockBackend directly.

### Buttons exposed by the blog Frontend

| Button | Arguments | What the user is asking for |
| --- | --- | --- |
| `register` | `username`, `password` | "Create me an account." |
| `login` | `username`, `password` | "Let me in." |
| `claim_blogger_identity` | `desired_name` | "I want to publish under this name." |
| `publish_post` | `content_size` | "Put this new post out under my blogger identity." |
| `list_bloggers` | — | "Who's around for me to follow?" |
| `search` | `query` | "Find posts about this topic." |
| `fetch_feed` | `blogger_id` | "Show me this blogger's recent posts." |
| `fetch_post` | `post_id` | "Show me this specific post." |

Each button returns either `{ ok: true, data: ... }` or `{ ok: false, reason: ... }`. The agent reads the outcome and updates its own state and satisfaction.

### Properties of the button abstraction

- Buttons are scenario-defined. The blog scenario has the set above; a future livestream scenario would have a different set (`go_live`, `watch_stream`, etc.).
- Buttons describe **intent**, never transport. There is no mention of HTTP methods, endpoints, or routing.
- The player's eventual design surface is the gap between "agent clicked button" and "backend received some request." For the prototype, that gap is zero.

## MockBackend

A single class implementing every operation the Frontend needs. Always succeeds (unless a precondition fails — e.g., registering an already-taken username). Always instant. All state in memory.

### Stored state

| Collection | Holds |
| --- | --- |
| `users` | `username → { password, owner_agent_id, blogger_id_or_null }` |
| `bloggers` | `blogger_id → { owner_username, post_ids[] }` |
| `posts` | `post_id → { blogger_id, published_at, size, topics[] }` |

`topics` is a small list of static topic strings drawn from a fixed pool when a post is published. `search` matches against this.

### Operations

One method per Frontend button. Each operation:

1. Validates simple preconditions (username exists, blogger owned by caller, etc.).
2. Mutates the relevant collections.
3. Returns the canonical correct answer.

There are no random delays, no failure injection, no rate limiting. It is a perfect oracle.

## AgentSimulation

The orchestrator that drives agents forward in time.

### Agent state

Per the user-behavior spec, every agent carries:

- `username`, `password` — set at spawn.
- `lifecycle_phase` — `onboarding`, `active`, `churned`.
- `satisfaction` — 0–100, starts at 50.
- `recent_history` — bounded ring buffer of the last N action outcomes.

Plus role-specific:

- **Poster:** `blogger_id`, `last_post_id`.
- **Reader:** `followed_bloggers` (list of blogger ids).

### Tick loop

On each tick of simulated time:

1. For each agent, by lifecycle phase:
   - **Onboarding:** advance through the bootstrap actions (register → login → role-specific post-onboarding).
   - **Active:** decrement spawn timer; if zero, the role's selector picks an action and the agent runs it.
   - **Churned:** decrement respawn timer; on zero, either remove or respawn fresh (per scenario config).
2. Each button click is recorded as one entry in the agent's `recent_history`, with the outcome and timestamp.

Time advances per real-time second by some configurable factor; the page can play, pause, single-step, or fast-forward.

## The page

A SvelteKit route at `/preview/agent-prototype`. Plain Svelte components, design tokens from `theme.css`, no canvas. Layout:

- **Controls bar.** Play / pause / step / reset / fast-forward. Scenario selector (only "blog" for v1).
- **Population view.** A list of every agent: role, username, lifecycle phase, satisfaction. Clicking an agent expands their `recent_history`.
- **Activity feed.** A scrolling log of recent button clicks across the whole population, e.g., `t=12.3s — reader-3 search("moonberry") → 2 results`.
- **Score.** The aggregate game score (mean reader satisfaction).
- **Backend state panel.** A collapsible debug view of the MockBackend's collections. Useful for sanity-checking that posts actually persist, follows are recorded, etc.

## What this prototype validates

1. Agents proceed through the correct lifecycle: spawn → register → login → claim/follow → active.
2. Each role acts on the right schedule and picks the right buttons in the right ratios.
3. The follow relationship works: readers pick bloggers from those who exist; feed-fetches target only followed bloggers.
4. The satisfaction model wires up end-to-end: outcomes drive satisfaction, satisfaction drives activity rate, activity rate drives churn.
5. The Frontend button abstraction holds: agent code never references HTTP, endpoints, or backend internals.

## What this prototype does NOT validate

- Network simulation (latency, drops, throughput).
- The compute model.
- The PixiJS renderer.
- The player's endpoint-design surface (the gap between button-clicked and backend-received is collapsed here).
- `wrong-data` and `slow` and `failed` outcomes — with a perfect backend, every flow ends `success`. Failure-mode behavior will need a later iteration where artificial latency/failure can be injected.

## Implementation plan

Each module lives in its own directory under `app/src/lib/`, deliberately separate from the existing simulation engine, so the prototype can iterate without dragging the rest of the codebase along.

| Path | Responsibility |
| --- | --- |
| `app/src/lib/agent-prototype/MockBackend.ts` | In-memory state + one method per button. |
| `app/src/lib/agent-prototype/Frontend.ts` | The button class. Wraps MockBackend. |
| `app/src/lib/agent-prototype/Agent.ts` | Per-instance agent state and tick logic. |
| `app/src/lib/agent-prototype/AgentSimulation.ts` | Population, time, tick loop. |
| `app/src/lib/agent-prototype/scenario-blog.ts` | Blog roles, their flows, ramp-up timings, satisfaction deltas. |
| `app/src/routes/preview/agent-prototype/+page.svelte` | The page (controls, population view, activity feed, backend debug). |

The prototype does not reuse `Simulation`, `UserManager`, `RequestTracker`, or any of the existing engine classes — it is a clean room for the agent system specifically.

## Open questions

1. **Default population size.** Initial guess: 2 posters + 10 readers. Big enough to see dynamics; small enough that the activity feed stays readable.
2. **Failure injection.** Even though the backend is "perfect," we may want an optional toggle that adds artificial slowness to specific buttons, just to exercise the `slow` and `failed` outcomes. v1 or v1.5?
3. **Visual click animation.** A per-button-click flash on the agent in the population view would help debugging at the cost of complexity. Probably skip for v1.
4. **Sharing types with the real engine later.** Stay independent for now; cross-pollinate only when the real engine actually needs the same shapes.
5. **Persistence between page reloads.** Probably not needed — every page load starts fresh. Confirm before building.
