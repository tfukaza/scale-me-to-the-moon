# New Grad inspector profiles

Give each workload a profile that brings its engineering decisions into the machine inspector. The full sixteen-tool palette stays available on every board. Players can still choose machines, combine them, change the topology, and measure how their design meets the customer promises. A scenario with a single policy decision can still have several plausible designs when wiring, cost, or capacity matters.

## What players see

The inspector should answer **what can I change on this machine for this workload?** Use the existing game window with a short **Settings** section and a **Connections** section. Put capacity and service policy near the top. Group the connections together with their existing cable actions. For machines with no adjustable settings, show useful equipment details and connections immediately. Show inactive equipment and broken paths through the existing board and run feedback.

Aim for **three to six editable settings on a busy machine, with eight as an upper bound** across the inspector. Most current New Grad machines will need one to three. Wiring and equipment actions have their own space. Group related controls together and use one short explanation where it helps distinguish the proposed behaviors. Offer choices a reasonable engineer could try and give players evidence of the tradeoff. A passing design may require only one policy change. Some workloads teach a topology decision through wiring alone.

For **Festival opening**, the RabbitMQ inspector can look like this. The current values are the starter values.

```text
RabbitMQ
Settings
  Dispatch             [ Arrival order         ▾ ]
  Ordering             [ Parallel              ▾ ]
  Waiting slots        [ 16                    ▾ ]
  When the queue fills [ Reject new job        ▾ ]
Connections
  Public fiber → RabbitMQ
  RabbitMQ → FFmpeg
```

When a player chooses strict priority or weighted dispatch, put **Preferred job class** directly below Dispatch. Offer **None**, **Preview**, and **HD**, the two classes present in the workload. Keep all three dispatch methods. FFmpeg has a separate Capacity control. Queue slot limits and retries deserve space here because both can affect completion and deadline misses. Move acknowledgement and maximum attempts to Lost receipt, where write failures and redelivery give those policies a consequence. Keep the text neutral and let Measure report both deadlines and lease cost.

The scenario grid and chapter menu provide the entry points. Lessons show an isolated comparison and offer **Start goal**, which focuses the next relevant control. When a machine needs to be added, highlight it in Build. Keep the scored brief focused on the customer promise. For example, ask Guestbook players to save and reread a signature on one host, and use the lesson to compare SQLite with a separate database service. [Current tutorial review criteria](campaign.md#reviewing-tutorials-and-workshops)

## Profile contract

Add a small campaign UI module such as `inspector-profiles.ts`, keyed by **canonical workload ID**. A chapter's workloads resolve different profiles against the same installation. Reuse typed groups for decisions that recur together. Each New Grad workload names its fields, with a coverage check against `chapters.ts`. Tools absent from a profile still get the connections and equipment actions. A missing New Grad profile should fail validation during development.

```ts
'worker-capacity': {
  queue: [
    { policy: 'discipline' },
    {
      policy: 'preferred',
      choicesFrom: 'jobClasses',
      visibleWhen: { policy: 'discipline', oneOf: ['Strict priority', 'Weighted 2:1'] },
    },
    { policy: 'ordering' },
    { policy: 'capacity' },
    { policy: 'overflow' },
  ],
  encode: [{ control: 'capacity' }],
}
```

- **Use stable references.** Each field references a tool and its registered policy, or a built-in control such as capacity. Resolve labels, units, choices, and storage keys from the registry. Keep current persisted keys through the workshop's edit path, including legacy namespaced keys. Stable UI IDs can map to those keys. Deduplicate settings that express a single decision, such as generic Author reread versus Replica traffic on the read-after-write workload.
- **Curate choices sparingly.** Keep the real alternatives for each surfaced policy. Derive queue class choices from the workload's jobs, using the authored order in the inspector. Keep the choices available while the player experiments with wiring. Use explicit prerequisites only where the simulator has one, such as dispatch preference under a priority-based policy. For Night Shift permissions, represent the actual identities and common broader restrictions. Test the kept choices against the request matrix, including choices with equivalent effects.
- **Resolve presentation without mutating the installation.** Loading a profile reads the saved board. Edits and resets still use the existing edit, undo, and persistence flow. Switching workloads and opening lessons preserve the board, including settings outside the current profile. The simulator receives the complete installation and the grading path still measures customer outcomes.
- **Show what is in effect.** Where a stored value falls outside the displayed choices, represent the current value in the field and make clear when it has no effect on the current workload. Surface settings that affect a customer promise or a tradeoff the scenario asks the player to evaluate. Historical overrides outside the normal profile that still affect the run can appear under **Saved settings** with their actual value and an explicit reset. Resolve unset values against the same defaults the workload actually uses. A profile's order and choice labels must never determine simulation defaults.
- **Keep the UI and simulator boundary simple.** The resolver produces ordered field descriptions and receives workload facts, such as job classes, from the same data as the engine. The Svelte inspector renders the fields and sends edits using the existing callbacks. A profile has no scoring rules, starter values, save schema, or mechanism for altering the workload. Display observed outcomes from the simulator's snapshots and traces.

## New Grad review

The rows below cover all **12 chapters and 28 canonical workloads**. The settings column names the proposed editable fields. The design decisions column includes equipment that matters through wiring, and the alternatives and evidence to preserve during implementation.

| Chapter and workload | Settings to expose | Decisions and traces to preserve |
| --- | --- | --- |
| **Guestbook** · `embedded-store` | Node.js **Storage binding** with remote database and embedded SQLite. | Install the local file or keep the remote path and see which promises each design satisfies. With SQLite working and PostgreSQL still installed, the signature round trip succeeds and the one-host requirement still fails. |
| **Catalog launch** · `primary-capacity` | Node.js and PostgreSQL **Capacity**. Redis **Eviction** for cache designs. Node.js **Author reread** when a shared read path is available. | Resize app or database, add a cache, or split serving capacity. Show the database queue, timely reads, author rereads, and lease. Cache lifetime changes had no effect on the tested catalog board. |
| Catalog launch · `connection-pool` | PgBouncer **Connections** with 2, 4, and 8, and **Wait timeout** with 150 and 350 ms. | Eight connections admit all 16 callers within 100 ms. Four admit all 16 within 300 ms when callers can wait. The lesson holds the timeout at 150 ms. |
| **The viral blog** · `redis-hot-key` | Redis **Cache lifetime** and **Eviction**. Node.js **Capacity**, **Author reread**. PostgreSQL **Capacity**. | Route readers through Redis or buy origin capacity. Compare timely reads, stale public copies, fresh author rereads, and lease. Short and long TTLs can both pass with a suitable cache policy. |
| The viral blog · `cache-eviction` | Redis **Cache entries** and **Eviction**. | Two-entry LRU meets the featured-last goal at $5/hr. Three-entry FIFO gets two hits in both traces at $10/hr. The lesson uses the two-entry design and demonstrates how the last request can reverse the result. |
| **Launch day** · `watch-party` | Node.js and PostgreSQL **Capacity**. Node.js **Author reread** when a shared read path is available. | Compare serving capacity with caching the shared fixture. Show the app bottleneck and how the hit path changes work at the origin. On the tested board, eviction and lifetime affected public freshness, which this workload treats as an observation. |
| Launch day · `service-growth` | Node.js **Launch timing** and **Capacity**. PostgreSQL **Capacity**. | Compare simultaneous and staged launch with the same topology. Show served requests and satisfaction by customer group, plus active users. |
| Launch day · `fleet-planning` | Node.js **Capacity**, **Minimum warm instances**, **Provisioning**, and **Reserved instances**. | Make one fleet pass both opening rush and steady traffic. Indicate that prewarming is exercised during opening and reservation pricing is measured in the steady contract. Keep both on-time and lease metrics. |
| Launch day · `graceful-drain` | Node.js **Capacity** and **Scale-in action**. | Compare termination and draining. Use ready instances and outstanding replies to explain what survives retirement. |
| **Premiere Night** · `worker-capacity` | RabbitMQ **Dispatch**, **Preferred job class**, **Ordering**, **Waiting slots**, and **Overflow**. FFmpeg **Capacity**. | Compare scheduling, extra slots or encoders, and admission behavior against previews, HD completion, and lease. Keep both the strict two-slot and weighted three-slot designs feasible. |
| Premiere Night · `private-render` | Connections provide the decision on FFmpeg and object storage. | Follow the accepted film through the worker and private output. Distinguish the rejected later upload from a missing output cable. A single accepted render gives scheduling and extra slots no useful tradeoff here. |
| **Dispatch desk** · `priority-fairness` | RabbitMQ **Dispatch**, **Preferred job class** with urgent, routine, and none, **Ordering**, **Waiting slots**, and **Overflow**. Celery **Capacity**. | Compare urgent-first, routine-first, weighted, and arrival order. Show each parcel class against its own deadline and the lease. |
| Dispatch desk · `keyed-order` | RabbitMQ **Ordering** with parallel, per order, and global, **Dispatch**, and **Preferred job class** with reserve, ship, and none. Celery **Capacity**. | Compare races and serialization. Show whether each shipment waited for its own reservation. Verify any priority preference still respects order within a key. |
| **Lost receipt** · `idempotent-writes` | RabbitMQ **Worker acknowledgement**, **Maximum attempts**, **Ordering**, **Waiting slots**, and **Overflow**. Celery **Capacity**. PostgreSQL and MySQL **Repeated write**. | Compare pre-commit loss, lost receipts, and a malformed job. Show settled writes, duplicate effects, and quarantine. Either supported store can be wired to the worker. |
| **The night shift** · `api-gateway` | NGINX **Forwarding policy** with first connected service and matching endpoint. Node.js **HTTP endpoint** with feed and search. | Assign services and wire a route to each. Show where the two request paths actually landed. |
| The night shift · `the-night-shift-policy` | Node.js **Read permission** and **Write permission**. Include broad access, role-based, resource-based, and deny options that the request set can distinguish. | Compare signed-in users, report worker, and worker for this resource on reads. Compare report worker, merchants, listing owner, and similarly plausible policies on writes. Keep each allowed and blocked request visible. |
| The night shift · `ingress-rate-limit` | NGINX **Redirect admissions per second** with unlimited, 2, 4, and 6. | Try both tighter and looser limits. Check articles and redirects independently. Resizing the application did not improve the tested unlimited design. |
| **Last seat** · `last-seat-expiry` | MySQL **Check at**, **Match checkout by**, and **Checkout deadline**. | Compare server read and database commit, seat ID and hold identity, and expiry enforcement. Show race, ownership, and deadline failures separately from final seat ownership. |
| **Chat catch-up** · `chat-catch-up-ordered` | PostgreSQL **Resume after**, **Partition by**, and **Index order**. | Compare the page boundary, channel partition, and index ordering. Show wrong replies separately from late replies. |
| Chat catch-up · `chat-reconnect` | Celery **Subscription start** with newest event and saved offset. | Compare delivery with the shared queue and log paths. Show the missed interval and replayed message. Both log retention values already cover the current gap. |
| Chat catch-up · `late-audit` | Kafka **History retention**. Celery **Consumer group** and **Subscription start**. | Wire live and audit readers. Compare a work queue to retained history and show the independent delivery counts. |
| **Index updates** · `location-index` | Elasticsearch **Subscription start**. | Trace the event feed into the index and read its latest version after reconnecting. The delivered updates have distinct versions. |
| Index updates · `search-index` | Elasticsearch **Subscription start** and **Repeated version**. | Hold replay constant while comparing two writes with one distinct page. Then try starting at the latest offset and inspect what was missed. |
| **Stay online** · `transit-alerts` | Redis **Cache lifetime** and **Eviction**. Node.js and PostgreSQL **Capacity**, plus **Author reread** for cached reads. | Compare freshness and lease under up-to-date alert demand. Keep dispatch rereads separate from public stale replies. |
| Stay online · `ingress-failover` | Connections on Public fiber, FRR, and NGINX. | Try two wires into a shared gateway, two gateways, or a direct independent path. Verify each single failure. |
| Stay online · `replica-routing` | Node.js **Replica traffic** and **Capacity**. PostgreSQL and replica **Capacity**. | Connect both replication and replica reads, then try sending all readers, only public readers, or nobody to the replica. Track fresh author rereads and public latency. |
| Stay online · `reader-failover` | Connections on PostgreSQL, its replica, and Node.js. | Wire distinct replication and read paths and recover the current publication. Read-only and promotion each qualified on the tested board. |
| Stay online · `remote-commit` | PostgreSQL **Write acknowledgement** with local and replicated acknowledgement. | Try a healthy and a cut replica path. Show writes confirmed during the cut and which confirmed versions survive. Recovery promotion is part of the modeled incident. |

The profile should give the player evidence for each surfaced decision in the score, run details, or board snapshot. During implementation, validate the proposed fields against an authored workload and a realistic board before surfacing them.

## Review evidence

I opened every New Grad workload, inspected its starter machines, and replayed all 28 lessons in Chrome at 390 px. The landing desk showed 12 pairs of lesson and scenario cards at both 390 px and 1280 px. The Premiere lesson also replayed at 1280 px, and its handoff opened the correct RabbitMQ inspector at both sizes. Node.js and PostgreSQL each currently expose 14 editable fields in Guestbook before connections. MySQL exposes 12 in Last seat. RabbitMQ exposes seven settings in Premiere Night, with nine options in the preferred-class menu. Most of those classes belong to other workloads.

The installed workshop and learning lab suites passed all 68 tests. The current tests cover a passing design and disconnected failure for every workload, and all lesson experiments. I also replayed representative options directly through the installed mission at seed 7143. Each group used the same demand with one changed policy or a stated design change.

| Replay | Current outcome |
| --- | --- |
| Premiere starter, strict with two FFmpeg slots, weighted with three, arrival order with three | 2, 8, 8, and 5 previews by opening. Hourly leases were $8, $16, $24, and $24. Both priority designs also finished HD. With six waiting slots and the two-slot strict design, retrying admitted enough work to finish all 16 jobs, but only seven previews arrived by opening. |
| Paired PgBouncer connection counts and primary resize | 2, 4, and 8 connections admitted 4, 8, and 16 of 16 queries. Resizing PostgreSQL while holding the pool at eight admitted the same 16. |
| FIFO and LRU on both eviction traces | Cache hits were 1 and 2 for FIFO across the two traces and 2 and 1 for LRU. Varying TTL on the fixed eviction replay gave the same result. |
| Dispatch ordering with two workers | Parallel made three premature shipments. A global queue had two shipments by the deadline. Per-key ordering had three on-time shipments and zero premature shipments. |
| Lost receipt at 1, 3, and 6 attempts with post-commit acknowledgement and deduplication | 4, 6, and 6 writes settled. The malformed job was quarantined with 1 and 3 attempts and remained unquarantined at 6 when the window closed. |
| Night Shift redirect admissions at unlimited, 2, 4, and 6 | Timely redirects and article reads were 100/10, 20/20, 40/20, and 60/20 respectively. Both 4 and 6 pass. Enlarging the application to 4× under unlimited admissions still gave 100/10 on the tested board. |
| Last seat, one control changed from a passing design | Checking at server read, matching seat alone, and leaving off expiry produced 3, 2, and 1 wrong replies respectively. |
| Chat pagination, one control changed from a passing design | Timestamp-only cursor gave 39 wrong replies. The alternate partition and index order gave 13 and 29 late replies respectively. |
| Remote commit with a connected replica | Local acknowledgement confirmed one edit during the cut and lost it. Waiting for the replica confirmed no edit during the cut and preserved all acknowledged edits. Both recovered the healthy edit. |

The review covers the chapter boards and their lesson inventory. The old New Grad scenario, video, database, access and named queue-stage links resolve into those boards. Direct-entry demonstration pages have their own interfaces. The current browser work inventoried all starter inspectors and replayed the Premiere flow end to end. Controls on potential add-on machines were checked through the policy registry and the mechanics used by each workload. The replay table records the original review. The two rebalanced workloads use the rules in the control matrix above.

## Implementation and acceptance

1. **Inventory the fields and validate the data.** Extract a stable registry view from the existing policy catalog and built-in controls. Implement the pure workload profile resolver with one entry for each canonical workload. Test that each field resolves to a valid policy, all choices are valid, the editable field cap holds, and the rank palette still has sixteen items for every workload.
2. **Pilot Premiere Night, Guestbook, and Lost receipt.** These exercise option filtering, topology-led work, and the reuse of the same machine for a different job. Build the inspector in the existing window. Check the same board on desktop and at 390 px, including keyboard access, closing the inspector, focus return, and an empty settings list. Compare both viable Premiere designs and an oversimplified arrival-order design against the same demand.
3. **Apply the matrix and update lesson handoffs.** Complete all 28 profiles. Use paired replays to validate the proposed fields. Check that every lesson points to a visible control, an equipment module, or a connection action on its scenario board. Keep requirements in the brief and experimental guidance in the lesson.
4. **Verify outcomes and existing designs.** Recreate a passing design through the filtered UI in every workload and try at least one plausible failure. Exercise saved settings across workload switches, undo, reload, and interrupted measurement. Compare metrics for identical installations before and after the UI change. Check that all intentionally offered alternatives can be expressed and the run evidence distinguishes the tradeoff.

[Current inspector](../../app/src/lib/campaign/WorkshopGame.svelte) · [Equipment and queue policies](../../app/src/lib/campaign/equipment.ts) · [Policy registry](../../app/src/lib/campaign/workshop-design.ts) · [Workload catalog](../../app/src/lib/campaign/chapters.ts) · [Installed simulation entry point](../../app/src/lib/campaign/workshop-run.ts) · [Lesson experiments](../../app/src/lib/campaign/learning-lab.ts)
