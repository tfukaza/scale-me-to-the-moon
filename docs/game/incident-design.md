# Advanced contracts and incidents

A player should be able to run a working factory, see a promise break, predict a change, and replay the same bad minute. Each contract pays for customer outcomes. The topology and scheduling policy belong to the player.

## Playable contracts

| Contract | What changes | What the player can learn |
| --- | --- | --- |
| 04 · Orbital relay | One deployed application server loses power for 12 seconds during broadcast traffic. A balancer with health checks immediately stops sending it new requests. Requests already using it can fail. | Spare instances preserve aggregate throughput. Upsizing the survivors also works. An idle standby cannot help a route that never reaches it. |
| 05 · Archive night | Compaction leaves one quarter of the primary’s normal service capacity for 15 seconds. The queue survives recovery. | A healthy database can still miss deadlines. Repeated reads can bypass it through a cache. A sufficiently large replica can carry public traffic while the primary handles authors. |
| 06 · Clickstream relay | The reporting store disconnects for 10 seconds at 14 clicks/s. The sponsor measures redirects and accounted events separately. | A mirror can keep inline counting available. Durable enqueue can keep redirects fast and defer counting. A small buffer loses arrivals and an undersized consumer can miss settlement. |

The network contracts require at least 95% of all public reads within 200 ms and the same percentage for the cohort arriving during the incident. Failed requests stay in the denominator. Both author rereads must see their edits and the lease must fit the budget. Clickstream requires at least 99% timely redirects and 99% of all clicks counted by the end of the trial, within $38/hr. Every successful redirect in its one-second batch model meets the latency deadline. Store acknowledgments and durable enqueues have bounded latency. This mode models capacity and accounting, with per-request timing reserved for the network canvas.

## The player's run

1. Read the forecast. The brief names the type of fault, its possible onset, duration, and the promises at risk. The first three contracts retain their existing rules.
2. Start a trial. The incident is scheduled on the simulation clock. Pause at onset to inspect the affected node. Accelerating playback or finishing instantly yields the same result.
3. Inspect the report. The network recorder identifies the machine, incident interval, on-time count, and a request from the affected cohort. The click pipeline shows the accepted backlog, peak occupancy, misses during the outage, and uncounted work at settlement.
4. Change one decision and replay the same seed. Use **New forecast** to vary the incident. **Stress test** runs a layout against eight seeds and lets the player open any row. A sweep is diagnostic and awards no money.

A seed fixes the onset and selects a target from the eligible machine IDs in stable order. Rewiring the same equipment preserves the draw. Adding or removing eligible machines can change the target. Random draws for incidents do not advance the workload generator. The live factory is outside the incident trial. A trial design can be deployed after inspection.

## Stress tests and balancing

| Experiment | Expected observation |
| --- | --- |
| Test a cache-backed relay with the two starter app servers | Healthy routing moves requests to the survivor. Its 88 req/s capacity cannot absorb the broadcast peak of roughly 114 req/s. |
| Add a third app to that layout and replay. Compare against two larger apps and a larger primary | Both layouts can pass. The spare-app and cache design costs $45/hr. The vertically scaled design costs $60/hr and uses no cache. |
| Take the archive through compaction with a public-read cache, then with a size-two replica taking public reads | Both can pass while author rereads stay on the primary. The cache costs less for this concentrated workload. |
| Run clickstream inline, then try a 160-event buffer with two workers or a mirrored sink with two workers | Inline loses 140 redirects during isolation. Both alternatives can meet settlement. The buffer accumulates debt and costs $28/hr. The mirror avoids the backlog and costs $34/hr. |
| Reduce that buffer to 40, then give a large buffer only one worker | The first layout rejects clicks as the buffer fills. The second can acknowledge clicks faster than its worker can deliver the report. |

The automated balance tests use several onset times and both application targets. They check the failed layouts as well as the successful ones. The batch sweep samples eight forecasts. A pass across those eight forecasts describes that sample.

## Next game elements

| Proposed element | Player decision and visible evidence | Ship when |
| --- | --- | --- |
| Cold-cache restart | Stagger restarts, reserve database headroom, or warm popular keys. Show cache misses alongside primary queue growth after recovery. | A test player can explain the second latency spike and mitigate it in two different ways. |
| Delayed health probes | Choose probe cadence and failover threshold. Expose the time from fault onset to detection, traffic rerouting, and first healthy response. | Two policies trade detection speed against probe cost or premature failover. |
| Consumer restart with duplicate delivery | Choose when to acknowledge and whether to store an idempotency key. Give the sponsor a ledger of unique, missing, and duplicate clicks. | Killing a consumer before and after commitment produces distinguishable ledger entries on a fixed seed. |
| Regional link outage | Place capacity in two failure domains and choose a route for writes when the inter-region link is unavailable. Pin a reader in each region and show the local record version. | Local availability and freshness can diverge in a way a player can inspect. |
| Compound incident | Combine two individually understood faults, such as a cold cache during a replica slowdown. Allow the same seed to be rerun with either fault disabled. | The individual runs explain the combined failure and the budget admits at least two viable responses. |

For the next blind playtest, give a player the stock relay and ask which machine they expect to queue once a server disappears. Record their prediction, first inspected trace, chosen change, and performance on a fresh seed. Repeat with clickstream and ask what the factory still owes immediately after the store recovers. If players can win by memorizing a shopping list, change the offered traffic mix, budgets, or customer promises before adding more fault types.
