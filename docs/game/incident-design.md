# Advanced contracts and incidents

A player should be able to run a working factory, see a promise break, predict a change, and replay the same bad minute. Each contract pays for customer outcomes. The topology and scheduling policy belong to the player.

## Playable contracts

| Contract | What changes | What the player can learn |
| --- | --- | --- |
| 04 · Orbital relay | One deployed application server loses power for 12 seconds during broadcast traffic. A balancer with health checks immediately stops sending it new requests. Requests already using it can fail. | Spare instances preserve aggregate throughput. Upsizing the survivors also works. An idle standby cannot help a route that never reaches it. |
| 05 · Archive night | Compaction leaves one quarter of the primary’s normal service capacity for 15 seconds. The queue survives recovery. | A healthy database can still miss deadlines. Repeated reads can bypass it through a cache. A sufficiently large replica can carry public traffic while the primary handles authors. |
| 06 · Clickstream relay | The primary trial disconnects the reporting store for 10 seconds at 14 clicks/s. The stress suite varies when and how long the store disconnects, and how much traffic arrives. | A mirror can keep inline counting available. Durable enqueue can accept redirects on arrival and defer counting. A small buffer loses arrivals and an undersized consumer can miss settlement. |

The network contracts require at least 95% of all public reads within 200 ms and the same percentage for the cohort arriving during the incident. Archive Night counts only timely replies that also reflect the latest acknowledged version of the dataset at request start. Failed requests stay in the denominator. Both author rereads must see their edits and the lease must fit the budget. Orbital Relay reports on-time, late, and missing replies across the surge and during the outage. Its scorecard also shows how many demand seconds met the 95% deadline target and records the health-check settings used for the run.

Each Clickstream profile requires at least 99% of arrivals to receive a redirect within 200 ms and 99% of all clicks to settle by 01:00, within $38/hr. Arrivals are spread across each second. Each worker takes 125 ms to count a click. An inline reply takes 35 ms after the count, and a buffered reply takes 50 ms after acceptance. An accepted buffered click occupies space until its count settles. A reply after 01:00 can still satisfy the visitor deadline, and settlement after 01:00 is tracked separately.

The Senior **Health-check timing** board lets players configure the probe interval and the number of failures or successes needed to remove or restore a backend. Orbital relay keeps its original immediate detection rule. The Junior **Lose an app server** board introduces manual wiring and lets players trace a reply through the survivor. [Redundancy boards](campaign.md#redundancy-boards)

## The player's run

1. Read the forecast. The brief names the type of fault, its possible onset, duration, and the promises at risk. The first three contracts retain their existing rules.
2. Start a trial. The incident is scheduled on the simulation clock. Pause at onset to inspect the affected node. Accelerating playback or finishing instantly yields the same result.
3. Inspect the report. The network recorder identifies the machine, incident interval, on-time count, and a request from the affected cohort. The click pipeline shows the accepted backlog, peak occupancy, misses during the outage, and uncounted work at settlement.
4. Change one decision and replay the same seed. Use **New forecast** to vary the primary incident. In Clickstream, **Stress test** evaluates the current layout against all eight named profiles. Select a row to replay its exact traffic and outage. All eight profiles must pass for the first fulfillment bonus.

A seed fixes the onset and selects a target from the eligible machine IDs in stable order. Rewiring the same equipment preserves the draw. Adding or removing eligible machines can change the target. Random draws for incidents do not advance the workload generator. The live factory is outside the incident trial. A trial design can be deployed after inspection.

## Stress tests and balancing

| Experiment | Expected observation |
| --- | --- |
| Test a cache-backed relay with the two starter app servers | Healthy routing moves requests to the survivor. Its 88 req/s capacity cannot absorb the broadcast peak of roughly 114 req/s. |
| Add a third app to that layout and replay. Compare against two larger apps and a larger primary | Both layouts can pass. The spare-app and cache design costs $45/hr. The vertically scaled design costs $60/hr and uses no cache. |
| Take the archive through compaction with the default public-read cache, then increase the primary to size two and shorten the cache lifetime to half a second | The default cache can meet the latency target while readers see old dispatches. A shorter lifetime refreshes copies sooner, and the larger primary absorbs the additional lookups during compaction. |
| Run Clickstream inline, then compare a 160-event buffer, a 240-event buffer, or an inline reporting mirror | With two workers, the 160-event buffer passes the primary trial and overflows during the long peak disconnect. A 240-event buffer passes the suite for $30/hr. Inline counting with a mirror and three workers also passes for $38/hr. With two workers and a mirror, queues push replies past 200 ms during sharp bursts. |
| Reduce that buffer to 40, then give a large buffer only one worker | The first layout rejects clicks as the buffer fills. The second can acknowledge clicks faster than its worker can deliver the report. |

The automated balance tests check failed and successful layouts. The Clickstream suite covers early and late disconnects, a longer peak outage, a steady campaign, and bursts during and after a disconnect.

## Next game elements

| Proposed element | Player decision and visible evidence | Ship when |
| --- | --- | --- |
| Cold-cache restart | Stagger restarts, reserve database headroom, or warm popular keys. Show cache misses alongside primary queue growth after recovery. | A test player can explain the second latency spike and mitigate it in two different ways. |
| Consumer restart with duplicate delivery | Choose when to acknowledge and whether to store an idempotency key. Give the sponsor a ledger of unique, missing, and duplicate clicks. | Killing a consumer before and after commitment produces distinguishable ledger entries on a fixed seed. |
| Regional link outage | Place capacity in two failure domains and choose a route for writes when the inter-region link is unavailable. Pin a reader in each region and show the local record version. | Local availability and freshness can diverge in a way a player can inspect. |
| Compound incident | Combine two individually understood faults, such as a cold cache during a replica slowdown. Allow the same seed to be rerun with either fault disabled. | The individual runs explain the combined failure and the budget admits at least two viable responses. |

For the next blind playtest, give a player the stock relay and ask which machine they expect to queue once a server disappears. Record their prediction, first inspected trace, chosen change, and performance on a fresh seed. Repeat with clickstream and ask what the factory still owes immediately after the store recovers. If players can win by memorizing a shopping list, change the offered traffic mix, budgets, or customer promises before adding more fault types.
