# Incident lab

The standalone Incident Lab is temporarily hidden during the workshop review. When standalone levels are enabled, open `/incidents`. The three historical trials pair interview workloads with operators’ outage reports. **The photo wire** is a fictional compound exercise based on two of those reports. The incident timeline is compressed. The thresholds, budgets, costs, resolver populations and offered loads are game parameters. The alternatives players can buy are hypothetical designs.

## From incident to contract

| Interview problem and incident | What actually failed | What the player can observe and change |
| --- | --- | --- |
| News feed delivery · Facebook, October 4, 2021 | A maintenance command disconnected the backbone. The authoritative DNS servers continued running, but their BGP advertisements were withdrawn when they lost contact with the data centers. Operators also lost normal remote access. | Follow a lookup through resolver cache expiry to the serving path. Independent authority restores fresh lookups. A separately reachable serving site carries pages. Prepositioned crews shorten isolation. DNS success and page delivery have separate denominators. [Facebook Engineering](https://engineering.fb.com/2021/10/05/networking-traffic/outage-details/) · [News feed prompt](https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-news-feed) |
| File storage · Amazon S3, February 28, 2017 | A maintenance operation removed more servers than intended. The index subsystem recovered enough capacity to serve reads before the dependent placement subsystem could allocate new objects. | A popular cached photo may open while an uncached photo fails. At the second recovery phase, both can open while new uploads still wait. Buy an independent copy or combine an edge cache with durable staging. Set the independent cell to favor downloads or uploads when both compete for its last slots. Measure downloads at arrival and uploads at settlement. [AWS incident summary](https://aws.amazon.com/message/41926/) · [File storage prompt](https://www.hellointerview.com/learn/system-design/problem-breakdowns/dropbox) |
| Ad click aggregation · Amazon Kinesis, November 25, 2020 | Adding front ends increased peer-thread demand per host. A thread limit disrupted shard-map maintenance. Front ends needed careful restarts while dependent services accumulated delayed work. | Compare peer demand with the per-host limit as a fleet expands. Split routing cells, increase per-host headroom or accept events in a bounded producer log and provision enough consumers to catch up. Count accepted and settled clicks separately. [AWS incident summary](https://aws.amazon.com/message/11201/) · [Click aggregation prompt](https://www.hellointerview.com/learn/system-design/problem-breakdowns/ad-click-aggregator) |

A forecast fixes both incident onset and arrivals. Finish the starter trial, change a design decision and replay. The recorder retains the previous result for the same case and seed. Select a phase to inspect its first second. A passing design meets its customer promises and cost ceiling. After the first incident starts, Backbone and Photo Wire also allow at most one consecutive second with demand and zero delivered pages or downloads. Upload and click settlement still use their by-close promises.

## Endless operation

The same families enter the random incident pool at 1,000 active users. All three are available immediately in **Sandbox → World settings** for controlled drills.

- **Isolate the backbone.** New public visits require an independent DNS authority on Clients and a working path through a router with independent transit. This sandbox exercise models fresh lookups. The contract models twelve resolver caches and TTL expiry. Private click workers can still drain accepted work.
- **Restart object storage.** Primary-backed requests and new media placement stall. Cache hits and separately routed replicas can still serve reads. The primary index returns after 11 seconds. New uploads can resume after 22. The photo contract adds an independent storage cell and upload staging.
- **Scale the shard fleet.** A shared routing cell can saturate even when workers and both reporting stores are healthy. A durable buffer buys time. Splitting routing cells in the click-worker inspector preserves delivery through the scale-out. Requests already admitted to a private link can finish.

## More common interview problems

These are candidates for future contracts. Each calls for a new customer-visible outcome, so it can add a distinct game mechanic to the existing feed, object, and event operations. The prompts are listed in the [System Design Primer](https://github.com/donnemartin/system-design-primer#system-design-interview-questions-with-solutions).

| Prompt | Scenario and observable tradeoff |
| --- | --- |
| Design a URL shortener | Run a campaign while links expire or are revoked. Edge caching improves repeat redirects, but some users may still reach a revoked destination. Score correct destinations and response deadlines separately. |
| Design a web crawler | Crawl several hosts with different refresh rates and request limits. A shared frontier, per-host queues or adaptive scheduling compete on index freshness, unique coverage and host overload. |
| Design a key-value store for search | A popular query overloads one partition. Add replicas, split keys or serve bounded-stale results. Measure hot-key latency alongside the fraction of readers who see recent edits. |
| Design a personal finance aggregator | Banks deliver duplicate and delayed transaction updates after reconnecting. Compare ingestion buffers, idempotent writes and scheduled reconciliation. Measure duplicate charges, balance correctness and time to catch up. |

## Authoring a scenario

The lab runs a recipe of connected components. Each installation owns its cache, resolver state or queue. Wires carry measured quantities each second. A downstream cache sees only requests that made it through its upstream route. Contracts can still score all arriving customers.

**The photo wire** uses this recipe. The public edge feeds the photo store. Staff uploads have an independent entrance. The two clocks let a storage restart overlap a backbone failure.

```ts
recipe: {
  traffic: readTraffic,
  events: { isolation: 0, restart: 9 },
  parts: [...publicEdge, ...photoStorage('edge.served', 'traffic')],
  promises: [
    { ...downloads, goal: 90 },
    uploadSettlement,
    { label: 'Readers resolving the photo desk', goal: 90,
      served: 'dns.resolved', offered: 'traffic' }
  ],
  gauges: [
    { label: 'Pending uploads', signal: 'writes.pending' },
    { label: 'Requests reaching the edge / s', signal: 'edge.served' }
  ]
}
```

To add a contract, add its brief, recipe, controls and lease budget to [the case catalog](../../app/src/lib/factory/cases/catalog.ts). Give it a stable ID for the URL and saved design. Use an existing group from [assemblies.ts](../../app/src/lib/factory/cases/assemblies.ts), or list individual installations. The scenario selector, recorder, cost calculation and scoring read the definition directly.

| Recipe field | How it works |
| --- | --- |
| Traffic and timing | Set base and peak requests/s and the surge interval. An optional `forecast` sets the duration and inclusive onset range. The seed fixes onset and traffic variation across replays. Each named event is an offset in seconds from onset. |
| Component inputs | Use a number, a control such as `'$ttl'`, a workload source such as `'traffic'`, or an output such as `'dns.resolved'`. A clock such as `'clock.restart'` supplies signed seconds since that event. |
| State and wiring | Give each installation a unique ID. The runner sorts the connections before play. Use `{ previous: 'writes.pending' }` to reserve capacity for the prior tick’s backlog. Delayed wires begin at zero. Missing ports, unknown controls and same-tick cycles fail at installation. |
| Customer promises | Each promise names its numerator, denominator, goal and label. The runner sums counts over the whole trial. Use the original traffic source as the denominator when upstream losses matter. Set `counter` to chart completions per second, or leave it out to chart the success percentage. |
| Recorder gauges | Name any outputs worth plotting, such as pending uploads, free capacity or traffic reaching a particular stage. Each gauge gets its own recorder channel. |

The [component library](../../app/src/lib/factory/components/index.ts) includes transit, resolver caches, capacity gates, derived arrivals, storage recovery, capacity reservations, cached reads, staged writes, shard routing and event delivery. New behavior such as deduplication would need one new component. Later recipes can wire that component to any compatible workload. The event delivery component uses the existing click ledger and bounded transport.

The sandbox applies the same backbone, storage and shard failure rules to its installed graph. Its [fault catalog](../../app/src/lib/factory/world-events.ts) supplies target selection, duration, random weights and manual drill actions. The sandbox runs one world incident at a time. Overlapping clocks and customer contracts run in the Incident Lab.
