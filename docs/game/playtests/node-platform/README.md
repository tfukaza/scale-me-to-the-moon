# One Node.js platform

[Play the hybrid shift](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [Application logic review](../../node-platforms.md#application-logic-review) · [Measured results](../../campaign-playtest-report.md#everything-app--which-nodejs-server-should-take-the-next-call)

## Resize the platform

[Drag a row onto the deck](resize/dragging.png) · [See which Call blocks wider placement](resize/blocked.png) · [Follow a compact lookup](resize/compact-work.png) · [Compare the rerouted feed](resize/feed-fixed.png)

All four captures are from the 100-building hybrid at desktop size. The 4×5 route consults the post writer for a short inbox page. Request #55 returned the expected post in 188 ms after a stale 47 ms baseline.

## The Campaign museum

[Drag the roof narrower](campaign/dragging.webp) · [Call blocks an expansion](campaign/blocked.webp) · [3×3 lookup in progress](campaign/compact-in-flight.webp) · [4×5 write in progress](campaign/expanded-in-flight.webp)

The compact build carries through five goals. Compare a [stale fins delivery](campaign/carry-loss.webp) with the [right nozzle after purging](campaign/purge-win.webp). The [closed floor](campaign/compact-service-floor.webp) keeps its real launch dock, cache and PostgreSQL links. [Full playtest](../../campaign-playtest-report.md#the-museums-launch-tickets--resize-the-running-service)

## Compare a feed with the reader’s earlier page

[Earlier read through app-6](revision/earlier.png) · [A full but older page](revision/stale.png) · [The decision in progress](revision/during-filter.png) · [Filter sends the same request to the writer](revision/fixed.png)

Rae saw post 7 on request #456. The inbox later offered post 4 as the newest result. The fitted Filter sent #595 for a second lookup, and the correct page arrived in 188 ms.

## Roll out a handler

[Two Filters on one roof](rollout/two-filters.webp) · [Rae’s pallet on the fallback belt](rollout/live-diversion.webp) · [Both decisions for Rae](rollout/request-595.webp) · [Six fitted hosts](rollout/six-hosts.webp) · [Writer queue at close](rollout/writer-queue.webp) · [Follow Jo’s timeout](rollout/request-1703.webp)

The all-host design made the feed fresher and ran into the post writer’s two-connection pool. A selective rollout served more customers by their deadline. [Measured shift](../../campaign-playtest-report.md#everything-app--which-hosts-should-query-the-post-writer)

## Move a feed read to a local replica

[Missing posts replica cable](replica/jo-unwired.webp) · [Fast stale reply](replica/jo-batch.webp) · [Correct streamed reply](replica/jo-local-stream.webp) · [Read after the replication cut](replica/jo-replication-cut.webp) · [Applied state and pool](replica/follower-behind-after-cut.webp) · [Live catch-up](replica/live-catchup.webp)

Jo’s page became correct in 147 ms once the local follower streamed commits. Cutting the replication link kept the read path fast and left it with older posts. [Measured shift](../../campaign-playtest-report.md#everything-app--jo-reads-from-a-local-replica)

## Route around a replica outage

[Dead reader](refusals/jo-reader-dead.webp) · [Warm spare](refusals/jo-warm-spare.webp) · [Pallet on the Miss belt](refusals/live-refusal-turn.webp) · [Refusal reaches a writer Call](refusals/jo-primary-fallback.webp) · [Stale reader still answers](refusals/jo-quiet-stale.webp) · [Second query runs late](refusals/jo-guard-late.webp) · [Isolate the stale cable](refusals/jo-stale-isolated.webp)

The same pinned feed request distinguishes a refused read, a stale page, and a correct answer delivered after the deadline. [Measured shift](../../campaign-playtest-report.md#everything-app--a-dead-reader-and-a-stale-reader)

## Hand off reads to a dedicated spare

[Current spare with reads held](spares/warm-ready-held.webp) · [Jo after the local handoff](spares/warm-jo.webp) · [Cold spare waiting for its first copy](spares/cold-waiting-copy.webp) · [First copy applied](spares/cold-first-copy-applied.webp) · [Correct page arrives late over the WAN](spares/remote-jo.webp)

A planned handoff kept 463 of 465 feed reads on time. Waiting to connect the spare until a power loss cost five feed replies compared with a ready local spare under the same outage. [Measured shift](../../campaign-playtest-report.md#everything-app--when-should-the-spare-take-reads)

## Prepare cloud Pods for the screening rush

[Reservation with one ready Pod](cloud-capacity/reserved-only.webp) · [Scale up during the rush](cloud-capacity/live-boot.webp) · [Follow the refusal](cloud-capacity/refused.webp) · [Watch the fitted program](cloud-capacity/working-roof.webp) · [Warm reply](cloud-capacity/served.webp) · [Try the on-premises route](cloud-capacity/local.webp) · [Narrow WAN](cloud-capacity/narrow.webp)

On the 100-building hybrid, #876 reached a full Node.js host in 36 ms. A ready cloud Pod delivered in 167 ms. Fitting the endpoint on an on-premises host delivered the same preview in 47 ms. [Measured shift](../../campaign-playtest-report.md#everything-app--keep-the-screening-host-ready)

## Keep playback online through a host outage

[Reply lost after a storage visit](host-outage/interrupted.webp) · [Next viewer stops at the gateway](host-outage/unrouted.webp) · [Second cloud host](host-outage/cloud-spare.webp) · [Local host](host-outage/local-one.webp) · [Local bank](host-outage/local-bank.webp) · [Cut during Intake](host-outage/intake.webp) · [Lost Intake work](host-outage/intake-lost.webp)

The same power cut left two colocated Pods with zero later playback deliveries. A second wired host with two ready Pods delivered all 236 later requests while paying the same lease. [Measured shift](../../campaign-playtest-report.md#everything-app--spread-playback-across-hosts)

## Find the missing WAN leg

[Port stays on while the link is cut](wan-outage/cut-port.webp) · [Preview lost in transit](wan-outage/cut-interrupted.webp) · [Local app can’t reach its remote store](wan-outage/remote-store.webp) · [Complete local reply](wan-outage/cut-local-reply.webp) · [Lost upload receipt](wan-outage/write-after.webp) · [The upload is in storage](wan-outage/write-after-object.webp) · [Sky prints Pod template](wan-outage/sky-template.webp)

Four complete local routes served all 236 later gateway-2 viewers. A local app with only a remote store served none. [Measured shift](../../campaign-playtest-report.md#everything-app--keep-the-whole-playback-route-local)

## Resend an upload with its original key

[Lost acknowledgement](upload-retry/original.webp) · [Missing upload saved on retry](upload-retry/lost-write.webp) · [Repeated upload creates two more jobs](upload-retry/duplicate.webp) · [Reuse the first file receipt](upload-retry/reused.webp) · [Retry through another roof](upload-retry/alternate.webp)

Object-3 returns the original file after a lost receipt with its receipt reuse enabled. A resend after a lost upload writes the file and admits one Preview job and one HD job. [Measured shift](../../campaign-playtest-report.md#everything-app--resend-the-same-upload)

## Follow a film through the encoder queue

[Burst with receipt reuse](encoder-queue/reused.webp) · [Repeated render work](encoder-queue/retries.webp) · [Assigned worker](encoder-queue/worker.webp) · [Extra worker and finished film](encoder-queue/extra.webp) · [Playback arrives too early](encoder-queue/early.webp)

The receipt keeps separate times for Preview and HD. A result becomes playable when it returns to object storage. [Measured shift](../../campaign-playtest-report.md#everything-app--who-gets-the-next-encoder)

## Reserve a physical encoder

[Preview waits with a shared pool](render-reserve/shared.webp) · [Preview returns from a dedicated worker](render-reserve/reserved.webp) · [16 HD jobs waiting](render-reserve/queue.webp) · [Dedicated worker idle](render-reserve/idle.webp) · [Input lead only](render-reserve/one-way.webp) · [Return lead added](render-reserve/repair.webp)

One Preview-only worker returns #852’s Preview in 2.259 s with HD-first queueing. With Previews first, it can sit idle while HD work waits. [Measured shift](../../campaign-playtest-report.md#everything-app--who-gets-a-dedicated-encoder)

## Lend the Preview slot

[Open the creator's upload handler](render-lend/roof.webp) · [Inspect the borrowed HD assignment](render-lend/borrowed.webp) · [Preview still encoding at close](render-lend/late.webp) · [Strict reservation](render-lend/strict.webp)

The borrowed HD encode starts just before #2117's upload reaches storage. Reserving the slot gives that creator a 1.256 s Preview. Lending finishes one more HD among the ten tracked files. [Measured shift](../../campaign-playtest-report.md#everything-app--can-the-preview-worker-lend-a-slot)

## Follow a creator’s exact pickup

[Completed Preview on the playback roof](film-delivery/preview-roof.webp) · [Status returned while encoding](film-delivery/rendering.webp) · [Late Preview receipt](film-delivery/late-preview.webp) · [HD retrieved in time](film-delivery/hd-pickup.webp) · [Cut storage cable](film-delivery/cut.webp) · [Successful check after repair](film-delivery/repaired.webp)

Choose **Get Preview** or **Get HD** on the upload receipt to start a series of real reads. The pickup time includes the wait to check again and the trip to and from storage. [Measured shift](../../campaign-playtest-report.md#everything-app--can-the-creator-pick-up-their-own-film)

## Route the screening crew

[Upload refused at the only roof](creator-screening/refused.webp) · [Saved film with a late pickup](creator-screening/late.webp) · [Shared workers recover the pickup](creator-screening/recovered.webp) · [All 12 creators](creator-screening/crew.webp) · [Playback through the local roof](creator-screening/local.webp) · [Retry after a floor edit](creator-screening/retry.webp)

Two additional app routes get a receipt to every creator. Shared encoders also get every creator their Preview within five seconds. [Measured shift](../../campaign-playtest-report.md#everything-app--give-the-screening-crew-somewhere-to-go)

## Follow a ready notice

[Polling misses the deadline](film-notice/poll.webp) · [Notice arrives on the creator’s connection](film-notice/notice.webp) · [The separate file read](film-notice/pickup.webp) · [Callback cable cut](film-notice/cut.webp) · [Fallback retrieves the film](film-notice/fallback.webp) · [All 12 pickups with shared encoders](film-notice/capacity.webp)

A wired callback wakes the recipient when the Preview reaches storage. A follow-up through the normal playback roof brings back the creator’s exact film. [Measured shift](../../campaign-playtest-report.md#everything-app--send-a-ready-notice)

## Follow an event through Kafka

[Subscriber offset held](kafka-ready/held.webp) · [Producer's ready outbox](kafka-ready/outbox.webp) · [Exact read after reconnection](kafka-ready/pickup.webp) · [Replacement Pod read](kafka-ready/restart.webp)

The publisher and subscriber cuts delay different parts of the same delivery. The app commits a Kafka offset after the notice reaches the creator. A separate call through the playback roof brings back their Preview. [Measured shift](../../campaign-playtest-report.md#everything-app--catch-up-from-kafka)

## Give two crews room on the WAN

[Subscriber backlog](kafka-overlap/held.webp) · [Refused film read](kafka-overlap/refused.webp) · [Creator recovered](kafka-overlap/creator.webp) · [Live local playback](kafka-overlap/in-flight.webp) · [Local playback roof](kafka-overlap/local-roof.webp) · [Expired notice](kafka-overlap/expired.webp) · [Read the retained film](kafka-overlap/recovered.webp) · [Resize on the 60-building hybrid](kafka-overlap/resize.webp)

The 100-building hybrid shares its WAN between screening crews and the scheduled services. Adding a wired local playback path brings creator #1308's film back while the notice still arrives through the cloud app. [Measured shift](../../campaign-playtest-report.md#everything-app--two-crews-share-the-wan)

## Lay out the launch briefing

[3×3 media roof](briefing/media.webp) · [4×4 direct briefing](briefing/direct.webp) · [4×6 with a request in flight](briefing/extended.webp) · [4×5 alternate fallback](briefing/tight-fallback.webp)

[One-Call reply fails](briefing/incomplete.webp) · [Same ticket after fitting Pack](briefing/repaired.webp) · [Replica cable cut](briefing/no-replica.webp) · [Fallback to the primary](briefing/primary.webp) · [A warm spare](briefing/warm-spare.webp) · [Filter catches an older replica](briefing/older-copy.webp)

The briefing has one Call for the feed and another for the headline. The bigger roof can fall through to the headline primary when its replica refuses or returns an older edition. The compact circuit also survives the cut if a separate warm replica is wired. [Measured shift](../../campaign-playtest-report.md#everything-app--build-the-launch-briefing)

## Run both briefing Calls

[Active split roof](parallel-briefing/live.webp) · [Waiting for the second result](parallel-briefing/waiting.webp) · [One complete briefing](parallel-briefing/joined.webp)

[Same caller through serial primaries](parallel-briefing/serial.webp) · [Compact route to a replica](parallel-briefing/spare.webp) · [Missing lane](parallel-briefing/incomplete.webp) · [Cut headline cable](parallel-briefing/cut.webp) · [After cable repair](parallel-briefing/repaired.webp)

The posts and headline queries overlap and still borrow separate connections. Pack waits for both branches of the same ticket. [Measured shift](../../campaign-playtest-report.md#everything-app--the-two-halves-of-the-briefing)

## Follow the engine reference

[Active roof with the second Call fitted](key-study/active-roof.webp) · [Wrong engine](key-study/wrong-engine.webp) · [Same ticket after rebinding](key-study/engine-repaired.webp) · [Cone-only path](key-study/cone-only.webp)

The engine Call can read its key off the plan the first Call returned. The Filter saves an entire database trip when the caller asks only for the cone. [Measured shift](../../campaign-playtest-report.md#everything-app--follow-the-engine-reference)

## Pack Rae’s latest plans

[Full hybrid floor](batch-study/hybrid-floor.webp) · [Active 4×5 roof](batch-study/active-roof.webp) · [Individual lookups](batch-study/repeated-queries.webp) · [Same receipt after batching](batch-study/batched-query.webp)

[One-plan bypass](batch-study/one-plan-bypass.webp) · [The extra wait for one key](batch-study/unnecessary-batch.webp) · [Engines cable cut](batch-study/cable-cut.webp) · [After repair](batch-study/cable-restored.webp)

PostgreSQL sends each returned engine over the cable. Pack can use an engine more than once and keeps the plans in their original order. [Measured shift](../../campaign-playtest-report.md#everything-app--pack-raes-latest-plans)

## How long should a Call wait?

[Active 4×6 roof](deadline-study/active-roof.webp) · [Wait for the replica](deadline-study/wait.webp) · [Miss exits toward the spare](deadline-study/deadline.webp) · [Unused replies at the shared replica](deadline-study/ignored.webp)

[Direct route to the spare](deadline-study/direct.webp) · [Local refusal](deadline-study/refusal.webp) · [Stale spare](deadline-study/stale.webp) · [Measured shift](../../campaign-playtest-report.md#everything-app--how-long-should-a-call-wait)

## Who should get the short timeout?

[Hybrid floor](rollout-study/floor.webp) · [One roof](rollout-study/pilot.webp) · [The same fitting across the fleet](rollout-study/fleet.webp) · [Unused replies](rollout-study/reader.webp) · [The writer’s queue](rollout-study/writer.webp) · [Feed split between readers](rollout-study/distributed.webp) · [Two processor floors](rollout-study/two-floors.webp) · [Measured shift](../../campaign-playtest-report.md#everything-app--who-should-get-the-short-timeout)

## Follow request 85

![The repaired roof with the selected caller and the previous failure visible](18-repaired.png)

The [broken route](17-broken.png) lost the reply after a successful query. The [repaired route](18-repaired.png) delivered v1 in 155 ms. Select the [writer](19-writer.png) to follow the same ticket to its data.

## Read the live floor

| What to look for | Desktop captures |
| --- | --- |
| Each of the 18 hybrid hosts keeps its installed grid when closed | [District](03-all-hosts.png) |
| A cold read follows the miss belt to a second Call. A warm one replies immediately | [Redis miss](06-cache-miss.png) · [Writer returns](07-writer-reply.png) · [Cache hit](08-cache-hit.png) |
| Taking out one belt leaves the warm path working | [Belt missing](04-missing-belt.png) · [Belt restored](05-restored.png) |
| A first server returns the saved part | [Tutorial](15-tutorial.png) · [Rae's service](09-kit.png) |
| An address must distinguish two editions of one plan | [Service floor](13-closed-museum.png) · [Roof after repair](10-museum.png) |
| Different applications use the same sockets | [Pack](14-packed.png) · [Priority queue](11-replays.png) · [Constrained assembler](16-assembler.png) |
| A feed merges the reader’s prepared page and a celebrity’s posts | [Inbox backlog](audience-study/queue.webp) · [Node.js replay](audience-study/recovered.webp) |
| A bulk handler rollout follows installed leads to the spare | [Five wired peers](wired-rollout/preview.webp) · [Jo’s late reply](wired-rollout/blind.webp) · [Jo after selective rollout](wired-rollout/jo.webp) |
| Replay a fixed WAN cut with the same caller | [Uplink still powered](outage-study/cut.webp) · [Interrupted cloud reply](outage-study/failed.webp) · [Local route delivers](outage-study/recovered.webp) |
| Match the write receipt to the customer's promise | [Primary reply](receipt-study/local.webp) · [Fitted Call](receipt-study/roof.webp) · [Confirmed reply](receipt-study/confirmed.webp) |
| Route a newsletter and a briefing through one fitted endpoint | [Headline filter](collection-endpoint/filter.webp) · [Posts only](collection-endpoint/posts.webp) · [Combined reply](collection-endpoint/wiring.webp) · [Headline lead cut](collection-endpoint/cut.webp) |
| Read the same article through a replica or its primary | [Stale replica](collection-endpoint/article-stale.webp) · [Current primary](collection-endpoint/article-fresh.webp) |
| The service master and running copies have different jobs | [Sky prints template](12-pod.png) |

The [initial district](01-hybrid.png) and [initial open host](02-open-roof.png) document the split before removal. The later captures show the migration and live tests.
