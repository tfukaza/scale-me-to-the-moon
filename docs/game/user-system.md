# Client agents and satisfaction

**Gameplay specification · first edition**

[Save a pipe](http://localhost:5173/preview/blueprint-library) · [Follow a job](http://localhost:5173/preview/blueprint-library/clients) · [Compare newsletters](http://localhost:5173/preview/blueprint-library/newsletter)

Rae and Bo open the launch newsletter together. Bo asks, “Did you see Comet?” Rae checks her copy. Kite, Moth. No Comet. Her server answered first.

**The player should be able to follow one person, discover what let them down and change the installation to help them.** A pilot can be delighted with a fast print and disappointed with a stale newsletter on the same shift. Their profile describes what they care about. The shared rules decide what happened.

## What the player sees

Open [Rae’s launch rush](http://localhost:5173/campaign?chapter=kit-service&goal=4). Move the replay to **265 ms** and tap the two-person **Customers** button beside the goal. Twenty crews have waited 15 ms. Rae already made two trips. Scroll down to her name and check whether she got the kit she saved.

![The launch rush at 265 ms. Crew 1 wants kit 2 within 350 ms.](art/customers.png)

- **Connected** shows people with work outstanding, including anyone waiting between status checks. A visit starts with the first action and ends on a result, refusal that ends the request, disconnect or cutoff. A long-running job keeps one visitor in the list between requests.
- **Recent** shows people whose visits have all ended. One entry per person shows the latest open visit or, once all finish, the last to finish. Happy visits counts completed outcomes. A later success leaves earlier misses in the count. In [Four judges](http://localhost:5173/campaign?chapter=upload-intake&goal=2), four people follow eight uploads each. Each judge gets one entry, a count of open visits and a record of up to eight outcomes. Repeated polls spend capacity without adding visits.
- **Select a name** to see what that person asked for, how they feel and why. The list pauses the Campaign at the current instant. Close it, move the replay and reopen it to follow the same person. Rewinding before their arrival hides them. The service trace, queue and machine readings stay on the equipment side of the game.

On phones, use the same desktop machines, pilots, cables, cargo and background sprites. Zoom or reframe the whole floor. Keep the names easy to tap, even when the world zooms out. See [workshop camera and depth](workshop-world-space.md).

### Follow one order across visits

In [The review room](http://localhost:5173/campaign?chapter=review-room&goal=1) and [Launch replays](http://localhost:5173/campaign?chapter=launch-replays&goal=1), tapping the name on a roof ticket opens **Selected visit**. A later request from that customer can be open at the same time. Use the person, submission time and submission ID to select one visit. Keep every measured visit in the person's totals. The ordinary **Customers** button returns to the latest visit.

The [production application](../../app/src/lib/pallet/works/production-clients.ts) observes two events. The customer must receive a queue ticket, and the requested copy must become available by the deadline. A copy can be ready before its ticket arrives. An on-time local encoding can still miss the archive deadline. A customer can also miss the receipt while the worker finishes successfully. These observations add no polling traffic.

### Three ways to follow a customer

- **Pipe drawer.** Rae remembers her last confirmed save for Moth. Her next print request contains only her name and the ship name. When she gets a green pipe, she can point to her purple receipt.
- **Preview job.** Rae keeps the ticket until she sees Done. Let the player stop the floor when the worker finishes. Her last reply still says Running. Step to the next reply and watch her find out.
- **Launch canteen.** Choose a friend to compare their newsletter with the expected edition. A missing plan is visible even if both friends received an old copy. Let the player switch the worker or server route and replay the same visits.

A future floor interaction could pin a selected pilot’s ticket beside the desk and light up the cable carrying it. Walking pilots and following their tickets on the floor remain design work.

## Who knows what?

There are three independent views of a rocket plan.

| View | Source | Permitted use |
| --- | --- | --- |
| Personal memory | Confirmations and replies this pilot actually received | Select a saved plan, reuse a ticket, decide whether to check again |
| Ground truth | Accepted domain events, subscription scope and the request’s cutoff | Determine the answer the pilot was entitled to and explain any discrepancy |
| Installed system | Whatever reached the player’s tables, indexes, queues, caches and replicas | Compute the actual answer using real service time and capacity |

The simulator can know the truth even when nobody has a good copy. Friends comparing notes explain *why* Rae cares. They never have to make an extra network call to prove a mistake. A private save stays private. An unrelated publisher’s plans never enter Rae’s expected page.

```text
Sol publishes Comet
       ├── publication history ──► freeze entitled page when Rae opens ──┐
       │                                                               │
       └── player’s store ──► worker ──► inbox ─┐                       │
                        └─► direct lookup ──────┴─► delivered page ────┤
                                                                       ▼
                                                    compare content and elapsed time
                                                                       │
                                                       one outcome for this visit
```

Truth is read-only evidence. Keep it out of request payloads, lookup selectors, cache fills, retry decisions and response construction. An unfinished job cannot tell a pilot to stop checking. A delivered result can be judged against when the worker actually finished. The inspector may show both times.

## People, visits and requests

| Unit | State and lifetime |
| --- | --- |
| Person | Stable ID, reusable expectation profile, bounded memory, satisfied and ended visit counts. Persists through the measurement. A name is presentation. |
| Visit | One customer intent, its start, effective expectations, outstanding attempts, latest accepted evidence, earliest missed promise and terminal outcome. A person may have overlapping visits. |
| Request | One physical attempt. Initial submission, status check and retry each spend real capacity. They share the visit. A new intentional refresh begins a new visit. |
| Internal work | A database read, worker handoff or cache fill belongs to the request that caused it. It creates no extra satisfied customer. |

Each external action should have a person and an intent. Background maintenance and autonomous services can generate internal work. A scenario can supply recurring arrivals as data. The agent keeps state across them. Responses can unlock later actions, such as using a received job ID. Only engine events advance the simulation. A movement, a replay seek and a mood label never make requests.

```text
Idle ─► Waiting ─── correct answer within limits ──────────────────► Satisfied
           │
           ├──────── wrong answer or unresolved at cutoff ───────► Disappointed
           │
           └──────── missed limit ─► Concerned ── result or end ─► Disappointed
```

A settled visit contributes exactly once. Late replies and retries cannot change its outcome. A new visit can succeed and the pilot’s record still shows the earlier miss. Display the fraction of satisfied visits for that person. Before the first outcome, show waiting or idle. For a crowd, keep the number of people separate from the number of visits. If the goal asks for a proportion of happy visits, include unfinished visits at cutoff in the denominator. If it asks for people, weight each participating person equally and state the required individual standard. Existing service targets such as “95% current within 200 ms” remain separate measurements.

## Expectations are profile data

Start with the operation’s defaults. Apply the person’s relevant limits for that activity. A missing limit leaves the default in place. A duration exactly on the boundary passes. Changing an expectation alone must leave the traffic, service times and returned data identical. A policy that changes traffic, such as backing off after Queued, belongs to the request workflow.

| Promise | Rae | Bo | How to observe it |
| --- | ---: | ---: | --- |
| Print my pipe | Exact color | Exact color | Compare with the confirmed save at request time. No speed target. |
| Open the newsletter | 50 ms | 70 ms | From opening to receipt, with the exact latest three eligible publications in order |
| Receive a job ID | 500 ms | 500 ms | From the final byte of the upload to delivery of the ticket |
| Receive each status answer | 100 ms | 100 ms | From sending a check to receiving its reply |
| Hear news while waiting | 600 ms | 1,500 ms | From the ticket or last valid update to the next valid update, including Done |
| Discover the result | 600 ms | 1,500 ms | From worker completion to receipt of Done |
| Have the preview for launch | By 3,500 ms | By 3,500 ms | Absolute time on the shared run clock |

These are example pilots. The same person can want frequent reassurance during a launch and care only about the final result for an overnight report. Give the latter a final deadline and omit the update-gap limit. A different customer might request just the latest plan per publisher. That changes the requested data, so declare the query explicitly. A preference for speed never grants permission to send someone else’s plans.

## Experiment 1 · A ticket is a promise

![Rae and Bo react differently to the same check interval. The timeline shows the worker, database and pilot separately.](art/client-preview.png)

Start with the worker connected. Each pilot orders one preview. After the ticket arrives, their client checks immediately and then uses the installed interval. Every GET goes through the same server and status store. At most four checks per visit can be outstanding. A refused check records a miss and supplies no news. An older revision cannot turn Running back into Queued. A repeated, valid Running reply confirms that the job is still known. It cannot satisfy the final deadline.

```text
Rae     upload ───────► ID ─► check ─► Running ─► check ─► Running ─────► check ─► Done
API               enqueue                                              read status
Worker                └────────────── work ──────────────► finished
Database                Queued ─► Running ──────────────────► Completed
```

Measured with seed 7143. Times below are rounded simulated milliseconds.

| Check interval | Checks by Rae + Bo | Rae sees Done | Bo sees Done | Satisfied visits |
| --- | ---: | ---: | ---: | ---: |
| 1,200 ms | 3 + 3 | 2,710 | 3,260 | Bo only |
| 250 ms | 7 + 10 | 1,810 | 3,110 | Both |
| 10 ms | 133 + 181 | 1,662 | 2,901 | Neither. Both encounter refusals. |

Rae’s worker finishes at 1,630 ms in all three runs. At 1,200 ms between checks she learns about it 1,080 ms later. Try **Worker done** and then **Next reply**. Disconnect reporting and retry at 250 ms. The worker still finishes, the status never becomes Completed and both visits miss launch. Frequent successful status reads cannot hide a missing result.

## Experiment 2 · Did you see Comet?

![The same two friends open at 240 ms. Rae’s inbox lacks Comet even though her reply arrives first.](art/client-newsletter.png)

Sol and Uma each have one plan on file. Sol publishes Comet at 200 ms and Uma publishes Wisp at 800 ms. Rae and Bo open at 240, 390, 840 and 990 ms. Each opening asks for the newest three publications from the publishers they follow. At 240 ms that is **Comet, Kite, Moth**. At 840 ms it is **Wisp, Comet, Kite**.

Freeze the expected page when the client sends the request, before the server waits for a processor or cache. Include only publications committed by then according to engine event order. A new publication during the read cannot move the goalposts. This contract asks for that exact snapshot. A missing, extra, substituted or out-of-order ID fails. A full page can still be stale. Delivery delay never changes what belongs on the page.

| Worker copies to inboxes | Server reads originals | Rae | Bo | Explanation |
| --- | --- | --- | --- | --- |
| Yes | No | 2/4 at 28 ms | 4/4 at 38 ms | Bo’s copy arrives first. Rae gets the old inbox twice. |
| Yes | Yes | 4/4 at 48 ms | 0/4 at 78 ms | Merging removes duplicates. The extra lookup makes Bo late. |
| No | Yes | 4/4 at 38 ms | 4/4 at 58 ms | For two readers the original lookups fit both limits. |
| No | No | 0/4 at 8 ms | 0/4 at 8 ms | The empty reply is fast. Both miss the published plans. |

Give the same system a much larger breakfast rush as a follow-up. Ask which publishers justify prepared copies and which should be fetched on demand. A successful design should survive whenever the measured work still fits.

The preview uses a **live newsletter** with fixed subscriptions and one immutable ID per publication. The [personal library](blueprint-library.md#the-ten-most-recent-rockets) instead returns distinct saved plans. A future mailed edition would freeze its recipients on publication, retain an issue ID across corrections and track its revision separately. Timed subscriptions, corrections, retractions and a separate simulated conversation between friends are outside this preview.

## Implementation boundary

- [ClientAgent and ClientVisit](../../app/src/lib/game/resources/client.ts) own personal memory, visit state, limits, polling and settlement. [Upload service](../../app/src/lib/game/upload-service.ts) schedules checks through the existing clock and real services. A one-shot ticket lookup and a watch until completion are different intents.
- [Keyed values](../../app/src/lib/pallet/works/keyed-values.ts) listens to actual [PacketLine](../../app/src/lib/game/resources/packet-line.ts) sends and deliveries. Only confirmed writes enter memory. The pilot’s full logical address stays independent of the drawer key the player selects.
- [PublicationHistory](../../app/src/lib/game/resources/feed-projection.ts) retains up to a page per publisher independently of the installed storage key. [FeedService](../../app/src/lib/factory/feed-service.ts) captures each reader’s view at send, carries the visit through the real read and settles it on delivery or cutoff, including readers outside the visible trace.
- [Pilot data](../../app/src/routes/preview/blueprint-library/pilots.ts) declares personal tolerances. Scenarios supply people, records, traffic, equipment, incidents and objectives. They cannot supply satisfaction callbacks or expected outcomes. The application defines the operation and its correctness contract. The UI displays measured evidence.
- The [Customers inspector](../../app/src/lib/ui/ClientInspector.svelte) uses the same person view in the pipe, job and newsletter studies, all four goals of Rae’s kit service and the feed and upload workshops. The shared `clientsAt` function reconstructs a roster from visit readings at the replay cursor. It keeps future arrivals, results and misses hidden. The legacy audience view only has totals per group and labels them accordingly.
- Other Campaign applications still have existing demand generators. Migrate them at their shared request boundaries. Expose evidence for one pilot before adding any crowd-wide score. Future behaviors such as leaving, switching providers or inviting friends need explicit shared rules and a second workload.

For regression checks, replay the same seed in one advance and many short advances. Swap a profile, rename the story and change an objective independently. Compare traffic before comparing verdicts. A delayed lookup spanning a publication must retain its original expectation. A late result, a duplicate response and cutoff together must still settle only one visit.

[Simulation architecture](simulation-engine.md) · [Historical blog prototype](user-system-classic.md)
