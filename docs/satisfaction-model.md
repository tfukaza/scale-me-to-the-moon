# Satisfaction Model — Blog Scenario

> Status: implemented in the agent prototype. Mechanics-level — describes the math behind how user satisfaction reacts to platform behavior. The user-perspective view of the same thing lives in [`user-system-blog.md`](./user-system-blog.md).

## Goals

The model needs to:

1. **Be continuous, not threshold-based.** Satisfaction should respond linearly to platform quality — a 0ms / 0% backend yields fully satisfied users; a slow-but-working backend yields proportionally less satisfied users; a totally broken backend yields churn.
2. **Range over the full 0–100 scale.** Earlier discrete-delta versions saturated near 50 because positive deltas were small and the decay always pulled toward 50. The new model lets satisfaction reach 100 when the platform is perfect.
3. **React fast enough to be visible.** A user should notice a sustained change in platform quality within a handful of actions, not minutes of game time.
4. **Be smooth, not jumpy.** A single bad action shouldn't tank an otherwise-happy user, but a string of bad actions should.

## The flow

For each action a user completes:

1. **Compute the action's `quality` (0–100).** Based on whether it succeeded, whether it returned the expected data, and how long it took relative to the patience budget for that kind of action.
2. **Blend that quality into the user's running `satisfaction`** via an exponential moving average.
3. **Record the action's outcome label** (`success` / `slow` / `failed` / `wrong-data`) for display in the user's recent history.
4. **If satisfaction crosses the churn threshold downward**, the user gives up and leaves the platform.

## Action quality

Each action a user takes through a Frontend button produces one quality value in `[0, 100]`.

### Success path: linear in latency

For a successful action that returned the expected data:

```
quality = max(0, 100 × (1 − latency_ms / (2 × tolerance_ms)))
```

Read off the curve:

| Latency vs. tolerance | Quality |
| --------------------- | ------- |
| 0ms                   | 100     |
| ½ × tolerance         | 75      |
| 1 × tolerance         | 50      |
| 1.5 × tolerance       | 25      |
| ≥ 2 × tolerance       | 0       |

The patience budget (`tolerance_ms`) is per Frontend button — a user is more patient with a content upload than with a single post fetch.

### Per-button tolerance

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

### Failure paths

- The action returned an error or never came back: `quality = 0`.
- The action returned the wrong data (e.g., feed for blogger A came back with B's posts): `quality = 0`.

### Multi-step flows

A reader's `search` flow is: `search` → `fetch_post`. A reader's `read-feed` flow is: `fetch_feed` → `fetch_post`. The flow's quality combines the per-step qualities:

- If any step failed, the flow quality is `0`.
- If any step returned data that doesn't match what was asked for, the flow quality is `0`.
- Otherwise, the flow quality is the **mean of the step qualities**.

A flow that aborts at step 1 (because step 1 failed) is recorded with the step-1 quality, which is `0`.

### Empty-but-correct results

A search query that has no matches, or a feed for a blogger who hasn't posted yet, is the platform behaving correctly — the data simply isn't there. These are scored as **regular successes**, taking only the latency hit. The user is mildly disappointed they didn't find content, but they don't blame the platform.

## Satisfaction update — exponential moving average

Each user holds a `satisfaction` value in `[0, 100]`, starting at `50`.

When an action completes with quality `q`:

```
satisfaction = (1 − α) × satisfaction + α × q
```

Where `α = 0.25`.

This means each new action shifts the user's satisfaction a quarter of the way toward that action's quality. A few good actions in a row trend toward 100; a few bad actions trend toward 0. Past actions decay in influence at a rate of `(1 − α)ⁿ`, so the most recent ~10 actions dominate.

**Why EMA, not a fixed window average:** EMA is cheap (one number of state, no buffer), and the smooth exponential decay of past influence matches how impressions actually fade.

**Why no continuous drift toward 50:** earlier versions decayed satisfaction toward 50 between actions. With the EMA approach, the running impression already reflects whatever the platform has been doing — there's nothing for a separate decay to add. If the user stops acting (e.g., they churned), their satisfaction stays put until they act again.

### Worked example

A user starts at `satisfaction = 50` on a healthy backend. Each action they take has `quality = 100`. With `α = 0.25`:

| Action | satisfaction |
| ------ | ------------ |
| 0      | 50.0         |
| 1      | 62.5         |
| 2      | 71.9         |
| 3      | 78.9         |
| 5      | 88.1         |
| 10     | 96.7         |

After about 10 successful actions, they're effectively maxed out.

If the backend then turns sour — every action returns `quality = 0` — the same dynamics take them back down:

| Bad action # | satisfaction |
| ------------ | ------------ |
| 1            | 72.5         |
| 5            | 22.9         |
| 10           | 5.4          |

By the tenth bad action they're below the churn threshold.

## Activity rate scales with satisfaction

A user's effective spawn-timer interval is multiplied by:

```
activity_multiplier = max(0.3, satisfaction / 50)
```

- `satisfaction = 50` → multiplier `1` (baseline rate).
- `satisfaction = 100` → multiplier `2` (acts twice as often).
- `satisfaction ≤ 15` → multiplier clamped to `0.3` (acts about a third as often).

This produces a self-reinforcing dynamic: a happy population also generates more workload, exposing the platform to more chances to delight or fail.

## Churn

When `satisfaction < 10`, the user transitions to the `churned` state and stops acting. They are not removed from the population — they remain visible in inspection panels with their final history — but they do not generate new work.

There is currently no automatic respawn after churn. (See open question in `user-system-blog.md`.)

## Outcome labels (display only)

After computing quality, the action is also given a categorical label for the recent-history display:

| Label        | Condition                                                |
| ------------ | -------------------------------------------------------- |
| `failed`     | The action did not return a valid response.              |
| `wrong-data` | The action returned, but with data that didn't match.    |
| `slow`       | Successful and correct, but quality < 60.                |
| `success`    | Successful, correct, and quality ≥ 60.                   |

These labels do **not** drive the satisfaction math — they are derived afterward, purely for human readability when inspecting an agent's history.

## Game score

The platform's score, surfaced in the HUD, is the **mean satisfaction across all currently-active readers**.

- Posters do not contribute directly. Their dissatisfaction surfaces indirectly: an unhappy poster acts less often (via the activity-rate multiplier), which means fewer posts for readers to consume.
- Spawning, onboarding, and churned agents are excluded from the average — only readers in the `active` state count.
- If there are zero active readers, the score falls back to `50` (neutral).

## Tunables (and where they live)

Everything in this model that's a number — alpha, tolerances, churn threshold, activity scaling — is meant to be a knob. Currently they're hard-coded in `app/src/lib/agent-prototype/Agent.ts`. Reasonable next step: surface them as scenario configuration so different domains can pick different values.

## Open questions / future work

1. **Per-action weighting.** Should a slow `register` count as much as a slow `fetch_post`? Currently every action contributes equally to the EMA. Weighting by importance (signup matters a lot, individual feed-fetches matter less) could be more lifelike.
2. **Different α for going up vs. going down.** Real users tend to lose trust faster than they gain it. Asymmetric α (e.g., 0.15 for good actions, 0.4 for bad ones) would model that.
3. **Churn cooldown and respawn.** Currently churn is permanent within a simulation. The spec calls for an eventual respawn at a baseline; not yet implemented.
4. **Onboarding-failure penalty.** A user who can't even register currently gets the same per-action quality treatment as anything else. The spec has historically treated "never reached active" as the worst possible outcome; we may want to weight it more.
5. **Tolerance from the scenario, not the engine.** Right now the per-button tolerances are constants in `Agent.ts`. They should move to `scenario-blog.ts` so swapping scenarios swaps the patience profile too.
