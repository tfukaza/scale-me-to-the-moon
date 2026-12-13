# New Grad · Stay online

Played all five goals sequentially from Scenarios → New Grad → Stay online in an isolated Chromium save at 1440 × 900. Read each brief and worked example, tried the real board controls and Measure flow, repaired missed goals, and returned from the last result to the New Grad desk with **Complete**. Also exercised the first goal’s Build and inspector handoffs at 390 × 844 with reduced motion, verified focus on closing the inspector, and reloaded the partially edited board. [Playable route](http://localhost:5175/workshops/new-grad/availability) · [59 screenshots](../../screenshots/scenario-review/ng-availability/) · [Final desk](../../screenshots/scenario-review/ng-availability/49-chapter-complete.jpg)

## Highest-impact findings

1. **High · The very first cue points to an incomplete and over-budget solution.** Redis is the only machine mentioned by the cue. The board starts at the full $36/hr budget, so installing it raises the lease to $41/hr. After adjusting TTL, the cue immediately offers Measure while Redis has no cables. Wired Redis still fails until the player revisits other capacity and topology choices. See goal 1 for the measured recovery.
2. **High · Shared guidance switches to Measure after one edit even when dependent work remains.** The inline Redis TTL cue and the replica traffic selector are shown before their required connections exist. Inspectors then introduce a second Measure in the footer. Closing them already restores keyboard focus and a floating cue at the toolbar action. Use the existing shared action and gate the instructional step on the board state. Keep Measure available for players who deliberately want to test an incomplete design.
3. **Medium · Percentage alone obscures coverage.** Two direct fibers qualify four cases at 100%. A gateway plus independent direct path qualifies six at 100%. The first is a valid alternative under the code’s installed-serving-path rule. The brief names routers and load balancers without saying those cases only exist if the design uses them. Duplicate “Public fiber” case rows then make it hard to distinguish what was cut. Show the case count, endpoint IDs and dependency path.
4. **Medium · Writer outage repeats work from the previous goal.** The inherited replica and read route immediately pass. Combine the rehearsal with routing as a second test of the same build, or add a case where live primary routing and healthy standby behavior diverge. Keep the small diagram explaining replication versus serving.
5. **Medium · The initial spec lacks the light story, especially as roles change.** Moon Transit and the dispatch event were clear by the first lesson. The briefs subsequently switch among readers, authors and an editor with little explanation. Make this one dispatch desk keeping the same publication live, then lead each brief with the new customer stakes. The five suggested openings below preserve each goal’s measured promise.

## Goal 1 · Transit Alerts

### Open and teach

The first popup goes from “Transit Alerts” directly to 95%, 200 ms, two confirmed edits and $36/hr. The lesson then introduces the dispatcher, commuting readers and the effects of a stale cache. Move that premise ahead of the forecast and numbers. The short TTL table helps illustrate staleness, although it leaves out the timely-current share and misses routed to origin. Those omissions matter because the exercise has both a customer deadline and a lease limit. [Brief](../../screenshots/scenario-review/ng-availability/01-alert-brief.jpg) · [Lesson](../../screenshots/scenario-review/ng-availability/02-alert-lesson.jpg)

Suggested opener. “Moon Transit is sending commuters to the live alert page during a service disruption. Riders need the current instructions before they choose a route, and dispatch needs to see its own corrections as soon as they are confirmed.”

Add an optional **What Redis does here** primer where Redis is first named at Build handoff. Show a popular alert key, how Redis returns a cached version, when a miss reaches PostgreSQL and when TTL makes the next read fetch a new value. Compare expiry with explicit invalidation as a production option and mark expiry as the adjustable control used here. A player who knows HTTP and databases should be able to skip the primer and return to the same step. [Redis cache-aside documentation](https://redis.io/docs/latest/develop/use-cases/cache-aside/)

### Play and balance

The starter yielded **1.71%** timely-current reads, **0** fresh dispatcher rereads, **$36/hr**. I followed Build → Redis → place. Build’s callout is embedded above the tool and the inspector’s next step is embedded above TTL. “Inspect the stale replies” describes a scorecard task while highlighting TTL. Changing it to 1 second surfaced a second Measure in the inspector with both Redis connections missing. Connecting App → Redis → PostgreSQL and leaving the rest alone yielded **1.77%, 0, $41/hr**. The brief says “timely reads” in its scored list although stale fast replies are excluded. Use “Timely, current reads” everywhere and name the dispatcher in the reread metric. [Build](../../screenshots/scenario-review/ng-availability/06-alert-build.jpg) · [Disconnected cue](../../screenshots/scenario-review/ng-availability/09-alert-premature-measure.jpg) · [Wired failure](../../screenshots/scenario-review/ng-availability/11-alert-cache-but-budget-result.jpg)

The recovered browser board bypassed NGINX with direct fiber, raised Node.js to 2×, lowered the starter’s 2× PostgreSQL to 1×, and retained the direct App → PostgreSQL path and Redis TTL 1 s. It passed **98.26%, 2 fresh rereads, $33/hr**. With only the PostgreSQL downgrade outstanding it passed the customer targets and failed the budget at **$45/hr**. Let the first failure point to the congested machine and let the result show per-machine spend. A player can then choose what to move or resize. Removing NGINX is a valid result for this goal and should not later be treated as though the board still contains it. [Customer targets pass, lease misses](../../screenshots/scenario-review/ng-availability/14-alert-repaired-result.jpg) · [Passing result](../../screenshots/scenario-review/ng-availability/16-alert-passing-result.jpg)

Controlled replay used the installed mission at seed **7143**, 36 s, fixed demand and the recovered board. There was no separate warmup. Same placement, capacity and cable layout except in the no-Redis comparison.

| Decision | Timely, current reads | Stale public replies | Dispatcher rereads | Lease | Grade |
| --- | ---: | ---: | ---: | ---: | --- |
| Remove Redis | 0.60% | 0 | 0 | $28/hr | Miss |
| 8 s TTL | 91.15% | 310 | 2 | $33/hr | Miss |
| 2 s TTL | 94.29% | 200 | 2 | $33/hr | Miss |
| 1 s TTL | 98.26% | 61 | 2 | $33/hr | Pass |
| 0.5 s TTL | 98.77% | 43 | 2 | $33/hr | Pass |

Both short TTLs pass. The 0.5 s option improves the visible results over 1 s on this design, so the status quo table does not establish a cost to shorter TTL. Add origin read count, hit/miss share and peak origin queue, then use a fixed workload with enough refresh work to expose the shape of that tradeoff. [Installed replay](../../../../app/src/lib/campaign/workshop-run.ts) · [Current lesson example configuration](../../../../app/src/lib/campaign/learning-lab.ts)

## Goal 2 · Lose an ingress path

### Open and teach

“Keep readers connected through each single fiber, router, and load balancer outage” opens on an operational requirement. The useful shared-failure model only appears in the lesson. Its demonstration has an original gateway, while my carried board has no NGINX after meeting the previous goal’s lease. State that the demonstration uses a sample design. After the lesson, use the actual serving path to identify which component is shared.

Suggested opener. “Dispatch has one working route to its alert page. During the same disruption, any one part of the public entry path could go offline. Give commuters an alternate route that can still return the latest alert.”

Offer a skippable primer when a routed path first contains NGINX, with a request arrow back through the reverse proxy and its upstream. Explain how a proxy can front several apps and still be a shared dependency. Distinguish that role from a router carrying traffic to it. [NGINX reverse proxy docs](https://nginx.org/en/docs/http/ngx_http_proxy_module.html) · [Brief](../../screenshots/scenario-review/ng-availability/17-ingress-brief.jpg) · [Lesson](../../screenshots/scenario-review/ng-availability/18-ingress-lesson.jpg)

### Play and balance

The first cue says “Replay the fault that removes a shared component” in the fiber inspector. There is no replay button there, independent path suggestion or link to Build. Closing the inspector and trying toolbar Measure returned **0%**, with “DNS has no reachable public entry.” I installed another Public fiber using Build and wired it directly to the same app. It passed **100%**. This isolates single ingress failures while leaving the app shared, which is within this goal’s scope. The live window showed a 1-second result and the two fibers in place, without a glanceable failed path or per-fault timeline. Add a target selector and board trace as an optional post-score replay. Cross out the faulted device or cable and retain a colored surviving request path in paused and reduced-motion playback. [Fiber cue](../../screenshots/scenario-review/ng-availability/19-ingress-cue.jpg) · [Starter result](../../screenshots/scenario-review/ng-availability/21-ingress-inherited-result.jpg) · [Two-fiber live measurement](../../screenshots/scenario-review/ng-availability/22-ingress-two-fibers-live.jpg)

In matched replay, each fault case ran 24 s, with the fault from 6 s to 18 s and nominal ingress demand 48 per second. The workshop adapts the suite to a one-second summary. The eligible case list follows serving machines and serving ingress cables, changing when fitting the second path.

| Layout | Qualified / offered | Lease | Result |
| --- | ---: | ---: | --- |
| One direct fiber | 0 / 2 | $33/hr | Miss |
| Two direct fibers | 4 / 4 | $38/hr | Pass |
| Two fibers through one NGINX | 4 / 6 | $42/hr | Miss when gateway or its output cable is down |
| One through NGINX, one direct | 6 / 6 | $42/hr | Pass |

Label the denominator. If the design is intended to prove only “every installed ingress failure,” use that phrasing and explain why the simpler topology passes. If comparing a router and load balancer is central to the lesson, supply a project constraint requiring those roles or give a dedicated practice benchmark that includes them. [Fault-target enumeration](../../../../app/src/lib/redundancy/trial.ts) · [Drill presets](../../../../app/src/lib/redundancy/scenarios.ts)

## Goal 3 · Read-after-write routing

### Open and teach

The goal asks players to serve “the reading crowd” and let an editor see the latest change. The lesson uses a strong technical question about read-your-writes and explains the two routes, but assumes the player already knows what replaying a commit means. The brief does not connect the editor’s reread to the previous dispatch context.

Suggested opener. “A busy alert draws a surge of riders just as a dispatcher edits the headline. Share the read load across the database copies while making sure dispatch can immediately verify the new headline.”

An optional PostgreSQL standby primer should distinguish the writer’s commit, transport and application of transaction records, and the separate application read route. Give the two PostgreSQL tools explicit **Primary** and **Read replica** labels. Explain the read routing choices next to the control. The worked example explains “Everyone” vs “Public readers only,” but the inspector also offers **Primary only** and changes the labels. An instructional result should include all three real design decisions. [Brief](../../screenshots/scenario-review/ng-availability/24-routing-brief.jpg) · [Lesson](../../screenshots/scenario-review/ng-availability/25-routing-lesson.jpg) · [Two PostgreSQL cards](../../screenshots/scenario-review/ng-availability/30-routing-ambiguous-postgres.jpg) · [PostgreSQL standby documentation](https://www.postgresql.org/docs/current/warm-standby.html)

### Play and balance

Start goal focused Replica traffic even though no replica existed. **Public reads** unlocked the measure cue on that same board; the attempt delivered **19.51%** on time with **0** fresh rereads. The Build list presented two “PostgreSQL” cards with prices $12/hr and $7/hr. The price and icon differ, but there is no role in their text. I placed the replica, wired PostgreSQL writer → replica and Node.js → replica, and raised Node.js to 3× and replica to 4×. The browser result was **100%** on time with **1** fresh reread. Lead the lesson through the two missing paths before highlighting Replica traffic. Preserve both paths and attach the version to each reply trace. [Initial selector](../../screenshots/scenario-review/ng-availability/26-routing-cue.jpg) · [Failed board](../../screenshots/scenario-review/ng-availability/29-routing-no-replica-result.jpg) · [Passing board](../../screenshots/scenario-review/ng-availability/33-routing-passing-result.jpg)

Controlled 60 s replay held the completed $74/hr board, offered workload, reporting window and seed **7143** fixed. No separate warmup.

| Replica traffic | On time | Fresh editor rereads | Grade |
| --- | ---: | ---: | --- |
| All reads | 100% | 0 | Miss |
| Public reads | 100% | 1 | Pass |
| Primary only | 19.68% | 0 | Miss |
| Public reads with missing replication cable | 19.68% | 0 | Miss |

Keep this contrast. Equal paces hide a correctness failure under All reads. Add the version the editor expected and the one returned. Label the traffic metric’s scope and avoid equating “100% on time” with “100% correct.” The scenario scores fresh editor rereads; any broader rider freshness promise should be graded explicitly before it appears in the brief. [Read-after-write recipe](../../../../app/src/lib/campaign/catalog.ts) · [Scaling model](../../../../app/src/lib/factory/scaling.ts)

## Goal 4 · Serve reads with the writer offline

### Open and teach

The brief says to “Return the published version while the primary is offline.” That is the right promise, but it describes the test condition before the player learns why it matters. The lesson’s table removes and restores the app-to-replica cable. It usefully distinguishes the two paths, and could move faster by asking players to compare actual traces on their inherited board.

Suggested opener. “The writer hosting the alert goes offline right after dispatch publishes. Riders still need the last confirmed version while the writer is being repaired.”

### Play and balance

The lesson opens an inspector labeled PostgreSQL, where “Trace both the copy’s journey and the reader’s request” appears embedded above **Connections**. The two cables are visible as disconnect buttons, with no trace to expand in the inspector. Closing it and measuring the inherited configuration immediately returned **100%**, as expected from goal 3. This can be a short deliberate rehearsal within the previous scenario. To retain a standalone goal, introduce a different design constraint, such as a cold or lagging reachable replica and a freshness requirement, rather than repeating setup. Show read and replication paths as separate lines and disclose which version qualifies. [Brief](../../screenshots/scenario-review/ng-availability/34-reader-brief.jpg) · [Inline cue](../../screenshots/scenario-review/ng-availability/36-reader-cue.jpg) · [Inherited pass](../../screenshots/scenario-review/ng-availability/38-reader-inherited-result.jpg)

Headless replay held the $74/hr design and default writer fault (6–18 s in a 24-second case, nominal 32 per second). The inherited configuration passed **1/1**. Removing only the app-to-replica cable or only the replication cable each failed **0/1** with “Node.js has no wired available database.” Separate the two causes in result copy. A reachable copy with the wrong or missing version needs different repair guidance from a copy the app cannot reach. [Qualification and result evidence](../../../../app/src/lib/campaign/workshop-run.ts) · [Drill](../../../../app/src/lib/redundancy/scenarios.ts)

## Goal 5 · Remote commit acknowledgement

### Open and teach

The initial brief already has a sequence with two edits, a cut link, writer loss and recovery. It could use one sentence to explain why an acknowledgement matters to the editor, followed by the specs. The workable options both appear and have distinct consequences. The table only shows the acknowledgements during the cut. Add acknowledged versions lost after recovery and the healthy edit recovered to the same table. This lets both sides of the tradeoff appear before the player configures it.

Suggested opener. “Dispatch will send riders toward the route shown in its last confirmed alert. During a network partition the desk can keep publishing locally, or wait for the standby before it tells dispatch that an edit is safe.”

Optional production detail for the PostgreSQL primer. Real configurations can wait on different standby milestones such as writing, durable flush, or replay. Here **Wait for replica** is one simplified acknowledgement policy. A lost or unreturned confirmation in this scenario does not teach that every production client can infer the exact transaction outcome after a timeout. [Scenario brief](../../screenshots/scenario-review/ng-availability/39-commit-brief.jpg) · [Lesson](../../screenshots/scenario-review/ng-availability/40-commit-lesson.jpg) · [PostgreSQL commit acknowledgement configuration](https://www.postgresql.org/docs/current/runtime-config-wal.html)

### Play and balance

Default **Acknowledge locally** recovered version 2 and lost acknowledged version 3. The result shows the failure and offers **View publication history**, which proved what the statuses meant. Switching to **Wait for replica** retained version 2 and did not acknowledge the isolated edit. This finished the chapter. Surface a succinct recovered-version and acknowledgement summary in the main result and retain the trace for the details. Never offer the duplicated inspector Measure. At this stage Esc closed the inspector and returned focus and a genuine floating cue to the toolbar. [Lost version trace](../../screenshots/scenario-review/ng-availability/44-commit-lost-trace.jpg) · [Duplicate control](../../screenshots/scenario-review/ng-availability/45-commit-duplicate-measure.jpg) · [Toolbar handoff](../../screenshots/scenario-review/ng-availability/46-commit-toolbar-focus.jpg) · [Complete result](../../screenshots/scenario-review/ng-availability/48-commit-passing-result.jpg)

Same inherited board and installed mission seed **7143**, 7 s, fixed events at 1 s first publish, 4 s cut, 5 s isolated publish and 6 s recovery. Editor acknowledgements are part of the evidence.

| Acknowledgement policy | Healthy edit recovered | Acknowledged edits lost | Acknowledged during cut | Grade |
| --- | ---: | ---: | ---: | --- |
| Local | 1 | 1 | 1 | Miss |
| Wait for replica | 1 | 0 | 0 | Pass |
| Wait with replication cable absent | — | — | — | Miss, no replica received the publication |

Keep this goal as a distinct capstone. It introduces a customer-facing availability/durability decision and builds on the read route without treating the two as interchangeable. [Schedule and targets](../../../../app/src/lib/campaign/catalog.ts) · [Installed replication component](../../../../app/src/lib/campaign/installed-services.ts)

## Cross-goal menus and continuity

All five lessons used a static comparison and **Start goal**, with zero tutorial quizzes, multiple-choice gates or required practice replay menus. Real engineering choices appeared in the inspector. The most significant gaps were the two identically named PostgreSQL tiles, the missing **Primary only** comparison and the missing technology primers. The rank menu and results preserved goal order. The in-game menu, Run setup, Scenario goals, Build, relevant inspectors, results, Run details and trace were opened. A mobile reload kept the placed Redis and lesson-read state with **Review lesson** and **Start goal**. The mobile check stopped after the first goal’s setup and toolbar cue. [Game menu](../../screenshots/scenario-review/ng-availability/50-game-menu.jpg) · [Run setup](../../screenshots/scenario-review/ng-availability/51-run-setup.jpg) · [Scenario goals](../../screenshots/scenario-review/ng-availability/52-goals-menu.jpg) · [Mobile reload](../../screenshots/scenario-review/ng-availability/56-mobile-restored.jpg)

At 390 px the inspector was modal. The inline footer told me to measure while its modal backdrop blocked the actual toolbar button. Closing the inspector handed focus to the shared Measure and anchored a floating arrow nearby. Apply that pattern across the chapter. Use a positioned, dialog-contained floating cue near the real field while the modal is open, then a floating cue near Close if the next control is outside it. If a target is scrolled or panned out of view, guide to a visible action that reveals it. [Inline Build](../../screenshots/scenario-review/ng-availability/53-mobile-inline-build.jpg) · [Modal duplicate Measure](../../screenshots/scenario-review/ng-availability/54-mobile-inspector-dup.jpg) · [Floating toolbar cue](../../screenshots/scenario-review/ng-availability/55-mobile-toolbar-anchor.jpg)
