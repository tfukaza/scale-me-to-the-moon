> Historical blog prototype. See [Client agents and satisfaction](user-system.md) for the current design.

# User Agent System

Simulated users are the source of demand. They generate the workload the player's infrastructure must serve. Each user is an autonomous agent with goals and feelings — closer to a Tycoon-game guest than a load-test script.

This doc covers:
1. **Engine spec** — the scenario-agnostic agent model (roles, flows, world, lifecycle).
2. **Satisfaction & player-facing UX** — how an agent's experience becomes a mood, dashboard, and ripple effect on the simulation.
3. **Blog scenario worked example** — what blog users do and care about.
4. **Blog satisfaction math** — the concrete model behind satisfaction in the blog scenario (currently implemented in the agent prototype).

The first two sections are the engine; the last two are one scenario instantiated on top of it.

---

## 1. Engine specification

> Status: draft for review. Behavior-level only; no implementation details.

### Purpose

The system must:
- Generate believable, varied workload that stresses infrastructure in legible ways
- Make individual experience inspectable — any agent can be opened to see what they did and how it went
- Produce a clear game score from aggregate satisfaction
- Stay fully generic. Adding a new domain (livestreaming, e-commerce, multiplayer) should be a scenario change, not an engine change

### Concepts

#### Agent

An individual simulated user. Each agent has:
- An **identity** — unique id and display name
- A **role** — the category of user they belong to
- A **state** — per-role memory: who they follow, what they own, what they're trying to do right now
- A **satisfaction level** — a continuous 0–100 score that drifts based on experience
- An **activity rhythm** — when they next want to act

Agents are first-class. Players can click on one and see who they are, what flow they're running, and how their last few actions went.

#### Role

A category of agent. "Reader", "Poster", "Streamer", "Viewer" are all roles. A role defines:
- How many agents of this kind exist
- How often they act (their traffic rhythm)
- What they want to do (the set of flows they can run)
- How they choose which flow to run next
- How they're set up at spawn

Roles are scenario-defined. The engine knows roles exist but knows nothing about specific ones.

#### Flow

A named multi-step plan an agent executes when they decide to act. Each step sends a request into the infrastructure and waits for a response. Later steps can use data from earlier responses. Examples:
- "Read a blogger's feed" → fetch feed → fetch one of the returned posts
- "Upload a post" → POST the post
- "Watch a stream" → fetch manifest → fetch segments repeatedly

A flow can succeed, fail outright (a step times out), or partially fail (succeeded but slow, or returned wrong data).

#### World

The shared content state that lives outside any single agent. The world is what makes agents *related* rather than independent traffic generators:
- Blog world: bloggers exist, posts get published under them, readers follow some of them
- Livestream world: streamers own channels, channels go live, viewers subscribe

Roles read from and write to the world via hooks (e.g., "on spawn, follow 5 random bloggers"; "on successful POST, register a new post in the world"). The engine treats the world opaquely.

#### Outcome & satisfaction

When a flow completes, the engine reports raw telemetry to the scenario: per-step latencies, completion status (succeeded / timed out / dropped), and the response data each step received. The scenario decides what this means for the agent.

Different domains demand fundamentally different satisfaction models:
- **Blog** is mostly boolean — did the fetch succeed? was it the right post? Satisfaction moves in discrete steps as flows pass or fail
- **Streaming** is gradient — how laggy was each segment? how often did the stream stall? Satisfaction tracks continuous quality, not pass/fail
- **E-commerce** is mixed — checkout completion is boolean, browsing latency is continuous

Because of this, satisfaction math, scoring, decay rules, and churn thresholds all live in scenario code. The engine provides the raw signal; the scenario interprets it.

The aggregate "game score" surfaced to the player is also scenario-defined — average satisfaction is one option, but a streaming scenario might prefer "% of stream time without stalls" and an e-commerce scenario might prefer "completed transactions per minute."

### Behavior

#### Agent tick

On every simulation tick, an agent does one of three things:
1. **Advancing a flow.** If a request is in flight, wait. If the response just arrived, evaluate the step, then either start the next step or finish the flow.
2. **Counting down to next action.** Spawn timer ticks toward zero.
3. **Picking a new flow.** Spawn timer hit zero — choose a flow (per the role's selector) and start it.

#### Flow execution

1. Run the flow's start hook (set up any per-run state — e.g., pick a target).
2. For each step in order:
   - Build the request from the step's spec, the agent's state, and prior responses
   - Send it into the network
   - Wait for the response (or timeout)
   - Evaluate the step's success criteria
   - If unrecoverable, abort the flow with an outcome
   - Otherwise store the response and continue
3. Run the flow's complete hook (write back to the world if needed).
4. Apply the satisfaction delta.

#### Flow selection

The role decides how its agents pick what to do next. v1 needs only one mode:
- **Weighted random** — each idle tick, roll the dice over the role's flow weights

Later modes (state machine, world-driven) can be added without changing the engine surface.

#### Outcome reporting (engine)

When a flow finishes, the engine fires the flow's complete hook with raw telemetry:
- Total flow latency
- Per-step latency and completion status
- Per-step response data
- Whether any step timed out, was dropped, or errored

The engine does not interpret these signals. It just delivers them.

#### Satisfaction & scoring (scenario)

The scenario's flow-complete hook reads the telemetry and updates the agent however it sees fit. Different scenarios will adopt very different shapes:
- **Discrete (blog-style)**: maintain a satisfaction number; on each completed flow, add a fixed delta based on whether the flow succeeded, was slow, or failed
- **Continuous (streaming-style)**: maintain a rolling quality metric (e.g., last-30-seconds buffer ratio); update incrementally per step
- **Counter-based (e-commerce-style)**: track number of successful purchases vs. abandoned carts; satisfaction derived from the ratio

The scenario also decides:
- Whether and how satisfaction decays over time
- How the agent's current state modulates their activity rhythm
- When to mark an agent as "churned" and stop them acting
- How per-agent state aggregates into the player-facing score

#### Spawn order

Agents that *produce* world content spawn before agents that *consume* it. A reader can't follow bloggers that don't exist yet; a viewer can't watch a stream that hasn't gone live.

#### Lifecycle phases & bootstrap

Many scenarios require agents to complete onboarding before they can do anything productive. The canonical case is authentication: a backend won't accept any real request until the user has registered and logged in. Other examples: an e-commerce buyer confirming an email, a streamer claiming a stream key, a multiplayer client joining a lobby.

The engine supports this via a per-role **bootstrap** — an ordered sequence of flows that must complete successfully before normal flow selection begins. Bootstrap flows are just regular flows tagged as "must run first."

Lifecycle states (engine-managed):
- **Onboarding** — running bootstrap flows in order. Normal flow selection is disabled.
- **Active** — bootstrap completed; the role's selector picks among normal flows.
- **Re-onboarding** — the agent's session was lost (e.g., token expired, an authenticated request returned 401). Re-runs a *subset* of bootstrap (the scenario decides which steps are repeatable).
- **Churned** — bootstrap failed too many times, or normal flows have driven satisfaction below threshold. Agent stops acting.

The scenario decides:
- Which flows are bootstrap, and in what order
- Which bootstrap flows are repeatable for re-onboarding
- What event triggers re-onboarding (e.g., a flow aborted with "unauthorized")
- The failure-and-retry policy for bootstrap (retries, backoff, churn threshold)

#### Spawn ramp-up

Agents do not all spawn simultaneously. The scenario specifies a ramp-up window (e.g., 30 game seconds) over which the population is introduced. Keeps the load on bootstrap endpoints (registration, login) realistic — a slow trickle in, then steady state — rather than a thundering herd at t=0.

### Engine vs scenario boundary

| Concern                                                | Engine | Scenario |
| ------------------------------------------------------ | :----: | :------: |
| Agent tick loop                                        |   ✓    |          |
| Flow execution mechanics (request building, response)  |   ✓    |          |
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

### Litmus tests

The design passes if all of these are scenario-only changes:

1. **Blog**: readers follow 3–7 bloggers; prefer reading to searching 70/30; posters publish on a steady cadence.
2. **Livestream**: viewers watch live channels; idle if none are live; streamers go live for ~10-minute sessions.
3. **E-commerce**: buyers browse, sometimes purchase a previously-viewed product; sellers list new products occasionally.
4. **Mixed satisfaction shapes**: blog scenario uses discrete pass/fail; streaming uses continuous quality metric; e-commerce uses counter-based. All three coexist without engine changes.

If any of these forces a change to engine code, an abstraction has leaked.

### Open questions

1. **Correctness outcomes (`incorrect`)** — are these in v1, or do we ship with success/slow/failed only?
2. **Per-agent inspection UI** — which surface? A new sidebar list? Click-to-inspect on the HUD?
3. **Does the simulation tag packets with role/agent ID for stats**, or do we look that up from `RequestTracker` on the way out?
4. **Churn visualization** — do churned agents disappear from the world, or stay visible in a "left" state?
5. **Scenario lifecycle** — does the simulation reset world+agents on scenario switch, or migrate?

---

## 2. Satisfaction as the player-facing UX

User satisfaction is the RollerCoaster Tycoon "peep happiness" of this game. Instead of abstract metrics like "uptime 99.2%", the player sees individual users with names, faces, and moods — making the consequences of infrastructure decisions personal and visceral.

### User dashboard

A dedicated panel (think RollerCoaster Tycoon's guest list) showing all active users:

- **Name and avatar** — each user is a named individual
- **Current mood** — happy, neutral, frustrated, angry
- **Current action** — what they're doing right now ("Reading blog post", "Uploading photo")
- **Latency experience** — last few request latencies, color-coded (green = fast, orange = slow, red = unacceptable)
- **Satisfaction score** — a rolling average
- **Patience remaining** — how close they are to leaving

### Mood states

| Mood | Condition | Visual |
|------|-----------|--------|
| Happy | Consistent fast responses, no errors | Green indicator |
| Neutral | Acceptable latency, occasional hiccups | No indicator |
| Frustrated | Multiple slow responses or a recent timeout | Orange indicator |
| Angry | Repeated failures, high latency | Red indicator |
| Churned | Patience exhausted — user leaves | Gray, crossed out |

### Different tolerances

Different user profiles tolerate different latency:
- A "casual browser" might tolerate 5-second latency without complaint
- A "power user" gets frustrated above 2 seconds
- A "paying customer" has very low tolerance and high impact on revenue

### Ripple effects

Frustrated users don't just silently leave — they affect the system around them:

- **Reputation decay**: churned users reduce the rate of new user acquisition. A system that consistently makes users angry attracts less traffic over time. Slow-moving but powerful feedback loop.
- **Organic growth**: a system with consistently happy users attracts more traffic. Word of mouth brings in new users faster than baseline.
- **Scoring impact**: a player who maintains high satisfaction throughout a scenario scores better than one who oscillates between crashes and recovery, even if aggregate uptime numbers are similar.

Real-world lesson: reputation takes time to build and seconds to destroy. A 5-minute outage that churns 20% of your users has consequences that last far longer than 5 minutes.

### Aggregate view

The dashboard also shows:
- **Overall satisfaction** — percentage of users in each mood state
- **Churn rate** — users leaving per minute
- **At-risk users** — users close to churning
- **Happiest / unhappiest user** — quick identification of extremes
- **Reputation score** — affects new user acquisition rate

### Revenue tie-in

Different users have different revenue values:
- **Paying customers** — more revenue per request, lower tolerance
- **Free-tier users** — less revenue, more forgiving
- **High-value users** (enterprise, whales) — rare but losing one is disproportionately costly

Creates prioritization decisions: if your paying customers are frustrated but your free-tier users are happy, where do you invest? Add a fast lane for premium users, or improve the system for everyone?

### Why this matters

Raw metrics (99.2% uptime, 450ms avg latency) are abstract. Seeing "Alice is angry because her last 3 uploads timed out" creates an emotional connection that motivates the player to fix the problem. Backend performance isn't about numbers — it's about people having a good or bad experience.

---

## 3. Blog scenario — what blog users do and care about

> Behavior-level only. Underlying mechanics — endpoints, databases, sessions, tokens — belong in separate documents. The whole point of the game is for the *player* to design the infrastructure that fulfills these behaviors; this section just says what the users want.

### Common to both roles

Every blog user — poster or reader — wants to participate in the platform. Before they can do anything else, they go through the same first-time setup. After that, they don't think about authentication anymore; they just use the platform.

#### What a user is aware of about themselves

1. **Their username.** They pick it when they sign up. It is theirs alone.
2. **Their password.** They pick it when they sign up. It stays the same for as long as they're around.
3. **How they're feeling about the platform.** A satisfaction level that drifts based on how their actions go.
4. **A short memory of recent experiences.** Used when reflecting on how things have been going lately.

The user has no awareness of how the platform stores any of this, whether they're "logged in" in any technical sense, or how their requests are routed.

#### First-time setup

When a user joins, in order:
1. **Pick a username and password.** They invent both on the spot.
2. **Register.** "I want an account with this username and password." If the platform doesn't accept after several attempts, they give up and leave with a strong negative impression.
3. **Log in.** "I'm me — here are my username and password." Same fallback: repeated failure means they leave.
4. **Start using the platform.** From here on, behave according to their role.

Once a user has logged in, they stay logged in for the rest of their time on the platform.

### Roles

#### Poster

Someone who wants to publish blog posts under their own name.

**What a poster wants:**
- A presence under a recognizable identity
- To publish a new post whenever they have something to share
- Confidence that what they published actually went out

**What a poster does, in order:**
1. Goes through first-time setup (register, log in)
2. Claims a blogger identity for themselves — a public name other users can see and follow
3. From then on, every few minutes: writes a new post and submits it under their blogger identity

**What a poster cares about each time they publish:**
- It actually went through
- It happened reasonably quickly
- The platform didn't lose their post

#### Reader

Someone who wants to read other people's blog posts.

**What a reader wants:**
- To find posts on topics they're interested in
- To keep up with bloggers they already like
- For the platform to be responsive and to give them what they asked for

**What a reader does, in order:**
1. Goes through first-time setup
2. Picks a handful of bloggers (3 to 7) to follow from whoever is around when they arrive
3. From then on, every few seconds:
   - **Search.** Picks a topic, asks the platform to find posts. If at least one match comes back, opens the top result and reads it.
   - **Check a followed blogger.** Picks one of their followed bloggers at random, opens their latest feed, reads the most recent post.

   They're noticeably more likely to check on followed bloggers than search — roughly 70% feed-checks, 30% searches.

**What a reader cares about each time they act:**
- They got actual content back, not an empty result or an error
- The content matched what they asked for — feed for blogger A came back with A's posts, not someone else's
- It all happened reasonably fast

### How users feel about the platform

Every time a user finishes one of their actions, they form an impression of how it went, on a continuum from "perfect" to "completely broken." Their overall satisfaction is a smoothed running impression of recent actions — one bad experience nudges them, a sustained pattern reshapes them.

**A single action's impression:**
- **Instant and correct** — the best. Pushes their feeling toward fully satisfied.
- **Slightly delayed** — still works, but noticed. Slight push down from perfect.
- **Sluggish** — clearly negative.
- **Unbearably slow** — would have walked away. Effectively the same as a failure.
- **Failed** — timed out, refused, or never came back. Strongly negative.
- **Wrong** — came back with the wrong content. Strongly negative.

The boundary isn't a hard threshold. A feed loading in half a second feels good; a couple of seconds is okay-but-noticeable; much longer is just bad. Different actions have different patience budgets — users tolerate a slower upload than a slower feed-fetch.

**Over time:**
- Smooth, instant experiences → trends toward fully satisfied
- Steady mix of slow → settles in the middle
- Long string of failures → slides toward fully unsatisfied, eventually leaves
- Mood doesn't simply drift back to neutral on its own — it tracks recent platform experience
- A happy user is more eager and acts more often. An unhappy user pulls back
- A user who hits rock bottom gives up entirely

**The single worst outcome is not being able to get on the platform** — if a user can't register or log in at all, they never had a chance, and they leave with a strong negative impression that they don't recover from.

The platform's overall score is the average mood of the readers currently using it. Posters' moods matter too, but indirectly — an unhappy poster posts less, which means readers have less to read.

### A user's journey

The game starts with the platform empty. Users arrive in waves.

1. **Posters arrive first.** A small handful of posters sign up over a short window. Each claims a blogger identity once they're in.
2. **Readers arrive next.** A larger group signs up over a longer window. Each picks bloggers to follow.
3. **Steady-state use.** Posters publish every so often. Readers search and check feeds.
4. **Some users leave.** A user with too many bad experiences gives up. May come back later, fresh.
5. **The simulation resets.** When the scenario changes, everyone leaves and a new wave begins.

### Open questions

1. **Can readers change who they follow?** Default for now: no.
2. **What topics do readers search for?** A small fixed set is fine.
3. **Population mix.** Initial guess: roughly 1 poster per 10–20 readers.
4. **Returning users.** Same person (same username, follow list) or someone new?
5. **How patient is a user during sign-up?** Decides whether a hiccup costs the platform a population, or whether users retry.
6. **Do unhappy posters affect the score directly, or only through reduced posting?**

---

## 4. Blog satisfaction model — the math

> Status: implemented in the agent prototype. Mechanics-level — describes the math behind how user satisfaction reacts to platform behavior. The user-perspective view of the same thing lives in section 3 above.

### Goals

The model needs to:
1. **Be continuous, not threshold-based.** A 0ms / 0% backend yields fully satisfied users; a slow-but-working backend yields proportionally less satisfied users; a totally broken backend yields churn.
2. **Range over the full 0–100 scale.** Earlier discrete-delta versions saturated near 50 because positive deltas were small and the decay always pulled toward 50.
3. **React fast enough to be visible.** A user should notice a sustained change in platform quality within a handful of actions, not minutes of game time.
4. **Be smooth, not jumpy.** A single bad action shouldn't tank an otherwise-happy user, but a string of bad actions should.

### The flow

For each action a user completes:
1. **Compute the action's `quality` (0–100).** Based on whether it succeeded, whether it returned the expected data, and how long it took relative to the patience budget.
2. **Blend that quality into the user's running `satisfaction`** via an exponential moving average.
3. **Record the action's outcome label** (`success` / `slow` / `failed` / `wrong-data`) for display in the user's recent history.
4. **If satisfaction crosses the churn threshold downward**, the user gives up and leaves.

### Action quality

Each action a user takes through a Frontend button produces one quality value in `[0, 100]`.

**Success path: linear in latency**

For a successful action that returned the expected data:

```
quality = max(0, 100 × (1 − latency_ms / (2 × tolerance_ms)))
```

| Latency vs. tolerance | Quality |
| --------------------- | ------- |
| 0ms                   | 100     |
| ½ × tolerance         | 75      |
| 1 × tolerance         | 50      |
| 1.5 × tolerance       | 25      |
| ≥ 2 × tolerance       | 0       |

The patience budget (`tolerance_ms`) is per Frontend button — a user is more patient with a content upload than with a single post fetch.

**Per-button tolerance**

| Button                    | Tolerance |
| ------------------------- | --------- |
| `register`                | 800ms     |
| `login`                   | 600ms     |
| `claim_blogger_identity`  | 800ms     |
| `publish_post`            | 1000ms    |
| `list_bloggers`           | 500ms     |
| `search`                  | 600ms     |
| `fetch_feed`              | 500ms     |
| `fetch_post`              | 400ms     |

These reflect rough real-world expectations: writes get more leeway than reads, and the simplest reads (a single post fetch) get the strictest budget.

**Failure paths**

- Action returned an error or never came back: `quality = 0`
- Action returned the wrong data (feed for blogger A came back with B's posts): `quality = 0`

**Multi-step flows**

A reader's `search` flow is: `search` → `fetch_post`. A reader's `read-feed` flow is: `fetch_feed` → `fetch_post`. The flow's quality combines per-step qualities:
- If any step failed, the flow quality is `0`
- If any step returned data that doesn't match what was asked for, the flow quality is `0`
- Otherwise, the flow quality is the **mean of the step qualities**

A flow that aborts at step 1 is recorded with the step-1 quality, which is `0`.

**Empty-but-correct results**

A search query with no matches, or a feed for a blogger who hasn't posted, is the platform behaving correctly. Scored as **regular successes**, taking only the latency hit.

### Satisfaction update — exponential moving average

Each user holds a `satisfaction` value in `[0, 100]`, starting at `50`.

When an action completes with quality `q`:

```
satisfaction = (1 − α) × satisfaction + α × q
```

Where `α = 0.25`.

Each new action shifts satisfaction a quarter of the way toward that action's quality. A few good actions in a row trend toward 100; a few bad actions trend toward 0. Past actions decay in influence at `(1 − α)ⁿ`, so the most recent ~10 actions dominate.

**Why EMA, not a fixed window average:** EMA is cheap (one number of state, no buffer), and the smooth exponential decay matches how impressions actually fade.

**Why no continuous drift toward 50:** earlier versions decayed satisfaction toward 50 between actions. With EMA, the running impression already reflects whatever the platform has been doing. If the user stops acting (e.g., churned), their satisfaction stays put.

**Worked example**

Starting at `satisfaction = 50` on a healthy backend with each action `quality = 100`:

| Action | satisfaction |
| ------ | ------------ |
| 0      | 50.0         |
| 1      | 62.5         |
| 2      | 71.9         |
| 3      | 78.9         |
| 5      | 88.1         |
| 10     | 96.7         |

After about 10 successful actions, effectively maxed out.

If the backend then turns sour (`quality = 0` per action):

| Bad action # | satisfaction |
| ------------ | ------------ |
| 1            | 72.5         |
| 5            | 22.9         |
| 10           | 5.4          |

By the tenth bad action they're below the churn threshold.

### Activity rate scales with satisfaction

A user's effective spawn-timer interval is multiplied by:

```
activity_multiplier = max(0.3, satisfaction / 50)
```

- `satisfaction = 50` → multiplier `1` (baseline rate)
- `satisfaction = 100` → multiplier `2` (acts twice as often)
- `satisfaction ≤ 15` → multiplier clamped to `0.3` (acts about a third as often)

Self-reinforcing: a happy population also generates more workload, exposing the platform to more chances to delight or fail.

### Churn

When `satisfaction < 10`, the user transitions to `churned` and stops acting. Not removed from the population — they remain visible in inspection panels with their final history — but they do not generate new work.

There is currently no automatic respawn after churn.

### Outcome labels (display only)

After computing quality, the action is also given a categorical label for the recent-history display:

| Label        | Condition                                                |
| ------------ | -------------------------------------------------------- |
| `failed`     | The action did not return a valid response.              |
| `wrong-data` | The action returned, but with data that didn't match.    |
| `slow`       | Successful and correct, but quality < 60.                |
| `success`    | Successful, correct, and quality ≥ 60.                   |

These labels do **not** drive the satisfaction math — they are derived afterward, purely for human readability when inspecting an agent's history.

### Game score

The platform's score, surfaced in the HUD, is the **mean satisfaction across all currently-active readers**.

- Posters do not contribute directly. Their dissatisfaction surfaces indirectly: an unhappy poster acts less often (via the activity-rate multiplier), which means fewer posts for readers to consume.
- Spawning, onboarding, and churned agents are excluded — only readers in the `active` state count.
- If there are zero active readers, the score falls back to `50` (neutral).

### Tunables (and where they live)

Everything in this model that's a number — alpha, tolerances, churn threshold, activity scaling — is meant to be a knob. Currently hard-coded in `app/src/lib/agent-prototype/Agent.ts`. Reasonable next step: surface them as scenario configuration so different domains can pick different values.

### Open questions / future work

1. **Per-action weighting.** Should a slow `register` count as much as a slow `fetch_post`? Currently every action contributes equally to the EMA. Weighting by importance could be more lifelike.
2. **Different α for going up vs. going down.** Real users tend to lose trust faster than they gain it. Asymmetric α (e.g., 0.15 for good, 0.4 for bad) would model that.
3. **Churn cooldown and respawn.** Currently churn is permanent within a simulation. Eventual respawn at a baseline not yet implemented.
4. **Onboarding-failure penalty.** A user who can't even register gets the same per-action quality treatment. The spec has historically treated "never reached active" as the worst possible outcome; we may want to weight it more.
5. **Tolerance from the scenario, not the engine.** Per-button tolerances are constants in `Agent.ts`. Should move to scenario config so swapping scenarios swaps the patience profile.
