# Everything app

[100 buildings with cloud burst capacity](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) · [One site](http://localhost:5173/workshops/launch-grid?size=100) · [60 buildings](http://localhost:5173/workshops/launch-grid?size=60) · [Follow a request on the grid](../playtests/node-platform/README.md) · [Campaign coverage](../everything-app-coverage.md)

Launch crews publish news, post to followers and upload films. Viewers read, search, follow links, find a viewing site and watch previews. The screening rush starts at 12 seconds. Can your services return the right answers within 200 ms?

Follow a regular fiber from a Node.js deck to its Fabric panel. The thick trunk connects that panel to the writer bank’s panel. Several service links share the trunk, and the WAN is the only physical cable across the gap between sites. The machine inspector lists the individual service links and lets you cut or restore them. [Live floor recording](../recordings/everything-app-fabric.mp4)

Use **Scenarios → Labs and alternate builds** in Campaign. Each size and site arrangement keeps its own build. Choose **Starter** to start over, or **Undo** to restore the previous design. **Finish** advances through the rest of the 30 seconds. **Replay** runs the same 2,406 requests from the beginning with the current installation. Live interruptions affect the current run. A replay starts from the final switch positions.

## Replay the same outage

Open [Outage study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=outage). The WAN opens its circuit at 12 s and reconnects at 20 s. At 13 s select **WAN · cut until 20 s**. The port still has power. Open **app-14**, choose its latest playback request and pin #792. Finish the shift, then use **Compare without cut** to run the same offers with the same fittings. **Repeat with cut** restores the timed incident.

While paused before the next run, fit **Video → Play latest preview** on the wired local **app-10**. Add it to **app-4**, **app-12** and **app-16** to share the rush. Follow the pinned request's new store. In a separate run, try raising the cloud ready floor on **app-8**. See who that capacity can reach during the cut. The one-site version repeats the loss of gateway-2 and shows its effect on the feed. [Measured shift](../campaign-playtest-report.md#everything-app--replay-the-same-outage)

## Choose when a write can reply

Open [Receipts study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=receipts). A launch headline requires confirmation from its replica within 240 ms. A crew sharing a short link needs the saved link within 167 ms. The same two Node.js hosts handle both writes alongside the ordinary app traffic. At 1 s, inspect **app-2 → Publish headline → Last call #78**. A quick primary receipt can still miss the customer's durability promise.

On **app** and **app-2**, select the Publish headline Call and set its **Receipt** to **Wait for replica**. Keep Create short link on the existing local default. For another design, set the SQL default to **Wait for replica** at a writer and fit **Primary only** on both Create short link Calls. Follow the actual confirmation at the standby and the reply back through the app. Cut the replication leads to see a primary commit for which the caller gets no confirmation. The game models waiting for one standby to apply the write and reply, the durability boundary represented by PostgreSQL `remote_apply`. [Measured shift](../campaign-playtest-report.md#everything-app--which-writes-need-a-second-copy) · [PostgreSQL acknowledgement settings](https://www.postgresql.org/docs/current/runtime-config-wal.html#GUC-SYNCHRONOUS-COMMIT)

## Save Rae’s refits

Open [Refit study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=refit) and finish the shift. Open **Reads** and **Saves** to find Rae’s receipts. Her saves arrive together at 8.5 seconds. Compare the four returned plans before and after the refit. Moth switches to the green pipe in engine 17. Arrow drops its engine reference.

Open **Plans vault** and restart with the owner index. Compare **Query trace** on the same Open schematic receipt, then follow Moth’s save. Its database connection waits for another save to maintain the index. Use **Host** on a Node.js roof to compare the effect of another processor floor. Try keeping saves on all three roofs while moving the read work to two. [Measured shift](../campaign-playtest-report.md#everything-app--save-raes-refits)

## Preserve the flight record

Open [Flight record](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=flight-record) from Refit. Rae signs off Moth, keeps Vane editable, then changes their shared engine to a purple pipe. Run the starter and inspect **Reads**. Both saves can succeed while the signed plan later comes back wrong.

Pin Moth's pickup and open **Save roof**. Its filters route a component edit to Engines, a sign-off to one Plans Call and a draft to the other Plans Call. Try copying the submitted engine on the sign-off branch. Compare the pinned pickup and Vane's later read after replay. The signed plan can return from Plans alone. The draft's Plan row supplies a key for a second query. [Measured comparison](../campaign-playtest-report.md#everything-app--preserve-the-flight-record)

## Which server should handle playback?

Start on the hybrid floor. Choose **Find service**, select a WAN port and cut the connection. Finish the shift. Click **Video**, pin a failed request and select the last server on its route. Check the number of reachable playback handlers behind its load balancer. Is another server in the building bank capable of doing this work?

In **Find service**, select an on-premises Node.js host. Choose **Video → Play latest preview**. Fit the missing endpoint on one host or deploy it to the other hosts on this site wired to its gateway. Check the result on the other gateway. Replay and click the pinned number. A preview can be ready in storage while no application server has a free slot to handle it.

Try a second design with the cloud link working. Compare the cost of a wider WAN with moving application hosts back on premises. The WAN carries calls in both directions. Moving a host farther along the same platform changes no transit time.

### Keep the screening host ready

On the 100-building hybrid, remove **Play latest preview** from app-2 and app-14. Open the local WAN port and lease 200 transfers/s. Open app-8 and turn off autoscaling. Step beyond 12 s, then choose **Follow first admission refusal** on app-8. The host admitted 12 requests that second and refused nine. Pin #876 and try raising the **Ready floor**. During the shift the new Pod takes four seconds to boot. A replay starts with the chosen floor already provisioned.

Change **Billing reservations** to compare the cost of the same readiness plan. Refit the playback endpoint on app-10 to try its installed on-premises slot and storage link. Replay at 100 transfers/s to see what still reaches S3 under a tighter WAN lease. [Measured comparison](../campaign-playtest-report.md#everything-app--keep-the-screening-host-ready)

### Spread playback across hosts

In the same screening setup, place both ready Pods on app-8 and stop at 12 s. Take app-8 offline and advance. Follow the interrupted request from app-8 and the request with no app route from gateway-2. Pin either and restore power before the next measurement. Move one paid slot from app-8 to app-14, fit playback there and repeat the cut. Try fitting the same endpoint on several wired on-premises hosts and compare their pool limits during the rush. [Outage playtest](../campaign-playtest-report.md#everything-app--spread-playback-across-hosts)

### Keep the whole playback route local

Switch from a host cut to the shared WAN. At 12 s, cut the cable from either WAN port. Follow the blocked viewer from that port and pin the receipt. Try a single on-premises playback endpoint. Follow its S3 Call and check which site the store is on. Try the same incident with playback fitted on four wired local hosts. Keep the WAN up at 100 transfers/s in a comparison run to see how a capacity refusal differs from an interrupted transfer. [WAN playtest](../campaign-playtest-report.md#everything-app--keep-the-whole-playback-route-local)

### Recover an upload receipt

Use the **Upload film** endpoint on app-5 during the screening rush. Cut the WAN during #851’s trip to object-3 or during the return. Restore the link, open the failed receipt and choose **Resend same upload**. Advance and follow the retry. Inspect **Durable uploads**, **Waiting for a worker** and **Encoding now** at object-3. Try the fault again with **Reuse upload receipts** fitted at that store. [Upload retry playtest](../campaign-playtest-report.md#everything-app--resend-the-same-upload)

### Who gets the next encoder?

With the WAN up, open a completed upload from the Node.js roof. Send six retries or six new uploads to its assigned store. Follow the original film’s Preview and HD rows to the real workers. Try **Queue order** at that store while keeping the same input, then add a worker with both storage leads. Compare the time the preview is playable with the time the HD result reaches storage. [Encoder queue playtest](../campaign-playtest-report.md#everything-app--who-gets-the-next-encoder)

### Reserve a wired encoder

In the 100-building hybrid, pin upload **#852** at 13 s. Send six new uploads at 13, 17 and 21 s. On object-3, change **Queue order** to **HD first**. In a comparison run, set worker-3 to **Assignment · Preview only** before the first burst. Keep the same workers and cables. Finish both shifts and compare #852’s Preview and HD rows. Try the reservation again with **Previews first** and pause near 25.2 s to see whether the reserved worker gets any of the waiting HD work. [Reservation playtest](../campaign-playtest-report.md#everything-app--who-gets-a-dedicated-encoder)

### Lend a Preview slot

At 13 s, set object-3 to **HD first** and worker-3 to **Preview then HD**. Hold #852's receipt and send six new uploads once at 17 s. At 26 s, open app-5's **Upload film** endpoint and select **Last call #2117**. Follow object-3 to worker-3. The encoder is working on a borrowed HD file while #2117's Preview waits. Replay the shift with **Preview only** and **Shared**. Check both the pinned creator and the output totals on object-3. [Lending playtest](../campaign-playtest-report.md#everything-app--can-the-preview-worker-lend-a-slot)

### Pick up the exact film

In the hybrid screening layout, set object-3 to **HD first** and move the six-upload burst to 16 s. At 20 s, follow app-5’s latest upload to file 14 and hold its receipt. Choose **Get HD** at 23 s. At 26 s, select the latest upload on the same endpoint, file 15. Choose **Get Preview** at 27 s. Follow a **Last check** to the public playback roof and back to the receipt. At object-3, open **Creator pickups** to see both creators after the shift. Compare **Preview only** with **Preview then HD** at the encoder. [Pickup playtest](../campaign-playtest-report.md#everything-app--can-the-creator-pick-up-their-own-film)

### Send a screening crew

In the 100-building hybrid, use the 200-transfer WAN and keep two ready, billed Pods on app-14 with playback fitted. Turn off autoscaling on app-8 and app-14 for the comparison. At 13 s, fit playback on app-6, then open upload #852 and expand **Screening rush**. **Send uploads only** and **Send screening crew** run the same uploads. The second action lets the creators ask for their own finished Previews together. Watch the crew and scheduled service scores, then open creator #970.

In a comparison, connect app-2 and app-14 to object-3 before the rush. Try sharing worker-4, worker-13 and worker-22 with object-3 using both cable directions on each worker. Compare that with assigning the existing three encoders to **Preview only**. Use **Screening crew** at the bottom of the floor to return to the rush after editing equipment. Follow #970 from the restored receipt through **Last Preview check**. [Screening crew playtest](../campaign-playtest-report.md#everything-app--give-the-screening-crew-somewhere-to-go)

### Replace checks with ready notices

Keep the hybrid rush and the app-2, app-6 and app-14 routes to object-3. Keep the original three encoders. Fit an outgoing callback cable from object-3 to each of those apps. At 13 s under **Screening rush**, choose **Send crew for notices**. Follow #972 and compare the time its ready notice arrives with the completed **Last Preview check**. In another run, cut **object-3 → app-6** at 18 s. Compare the lost notice with a run using **Notices with fallback**. The normal storage Call can still retrieve the file in either build. [Ready notice playtest](../campaign-playtest-report.md#everything-app--send-a-ready-notice)

### Keep a ready notice through a restart

Use the same hybrid rush and share workers 4, 13 and 22 with object-3. Wire object-3 to Kafka and Kafka to app-2, app-6 and app-14. From #852 at 13 s select **Use Kafka notices**. At 18 s, cut **Kafka → app-6**, advance to 19 s and compare the ready topic's latest offset with app-6's committed offset. Restore the cable and follow #972 from the screening crew to the completed file read. Replay by cutting **object-3 → Kafka** instead. Check storage's outbox before restoring the connection. Try powering off app-6 at the same time to watch the recovery wait for a replacement Pod. [Kafka playtest](../campaign-playtest-report.md#everything-app--catch-up-from-kafka)

### Keep two screening crews moving

From the same hybrid installation, cut **Kafka → app-14** at 15 s. At 16 s, use the footer's **Screening crew 1** to return to #852 and start another crew with **Use Kafka notices**. At 18 s, lower the WAN lease to 100 transfers/s and restore the Kafka lead. Use **Earlier crew** and **Later crew** on the receipt to compare the waves. Open #1308, then **Last Preview check**. Try fitting playback on app-4 and wiring it to object-3. Compare the same creator's notice and film read with the wider WAN.

For an outage long enough to expire events, start the crews from #78 at 2 and 4 s and keep the subscriber cable cut from 3 to 28 s. Follow #136 in the earlier crew. Use **Check Preview again** and compare the read's own round trip with the full wait since upload. [Overlapping crews playtest](../campaign-playtest-report.md#everything-app--two-crews-share-the-wan)

## What did this request actually run?

On the hybrid starter, open **Find service → app** and leave the read handler selected. Click **Next module**. The game advances to the middle of an actual operation on that endpoint. An idle endpoint advances by at most a second. A step can belong to another caller during a rush. The displayed number identifies the caller.

Follow #25 from Intake 5 through Redis 1. A miss rises at 3, crosses belt 7, reaches the writer Call at 8 and returns through 12 to Reply 11. At 172 ms it still meets the deadline. The warm path through 2 and 6 takes #2365 just 47 ms. Remove belt 7, replay and inspect an affected read. The warm path still works. Restore the belt and replay again.

Choose **Yes** or **No** on a Filter and select the adjacent socket in the world. The two paths may converge. **Share lift** does the same for a Call. When using a different target, inspect the actual cable and resulting dataset. The host needs a route to its dependency.

## Keep the feed from going backwards

The starter has one host reading posts directly. The other hosts serve the live inbox. Press **Finish**, then **Older feed page** to find a reader who was sent an older page. **Earlier read** follows where that reader actually saw a newer post.

Open the **app** host’s **Open collection** handler. Grow the depth to five tiles and fit a Filter after the inbox Call. Send Yes to Reply. Give No a belt path to a second Call bound to **Primary** and connect its returns to Reply. Run the same routing with **Three posts?** and **At least last seen?**. The latter checks what the reader brought on the ticket. Compare Rae’s #595 and the query time at the writer.

A page can be empty or stale and still satisfy a reader’s minimum. Inspect the expected and received IDs on the completed ticket. Watch for other readers who miss their deadlines when the branch sends more queries to the same origin. [Desktop replay](../playtests/node-platform/revision/fixed.png)

## Share one handler across collection requests

In the [Audience study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=audience), prepare inboxes through 16 followers and copy the **Collection pilot** handler to the other serving host. Select **Round 2 · Add headlines**. The builds you fitted still serve posts-only tickets. Some readers now ask for a second piece of data in the same collection.

Choose **Fit briefing on app** to try the 4×5 circuit on the pilot. Its **Headline requested?** Filter routes combined tickets to the headline replica and the Launch briefing recipe. The other path assembles only the posts. Try **Stream commits** on the headline reader. Pin a combined receipt and replay after cutting only the app's headline lead. The footer shows the two request shapes separately. [Replay and screenshots](../campaign-playtest-report.md#everything-app--one-finished-reply-train)

An article is one endpoint too. On the [standard hybrid](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1) at standard traffic, open app-2’s **Open article** Call and set it to **Replica**. At 6 s, pin #366 from the latest call. Set the Call to **Primary** and replay. The same reader gets a different edition through the same fitted endpoint. [Measured receipt](../campaign-playtest-report.md#everything-app--where-should-the-article-read-go)

## Assemble one reply

Rae opens her newsletter after Ada and Kit post new schematics. Prepare the workshop lists at publish time and let PostgreSQL serve the large audience on demand. The subscriber inbox and the posts table return their own pages over separate leads. Select their Calls to see the output labels. At the Assembler, fit **Newest posts** and bind the two labels to **Posts** and **Additional posts**. The press reads both labeled pages on the incoming load and sends the three newest distinct posts as one reply train.

Compare the same visit with an inbox-only or SQL-only route under the same demand. Check the inbox write count, SQL wait and the three delivered IDs. An empty page can fill a bound slot. A label that never arrives leaves the slot unfilled. Choose Round 2 to add a headline for the readers who ask for it. The headline Call has its own label. Fit **Launch briefing** on that path and bind the headline alongside the posts.

In [Batch study](http://localhost:5173/workshops/launch-grid?size=100&hybrid=1&roof-study=batch), Plans and Engines are separate PostgreSQL tables. Batch keys asks Engines for the distinct references found in Plans. Each table returns its own row train. The finished train restores Plans order, including shared engines and empty optional slots. Follow the same request after interrupting a table lead or the final reply and inspect how far its train got.

## Assemble a launch briefing

Open **Roof study** on the 100-building hybrid. Find **app-7** for the 3×3 media roof, **app** for a 4×4 briefing, and **app-4** for its 4×6 fallback. Follow a briefing to see the posts and headline Calls, and the Pack that combines them. On app-2, refit its one-Call briefing so it also retrieves the headline and goes through Pack before Reply. Find an old failed call, pin it, and replay your build.

Compare the two complete circuits on app-4. Cut its **reader** cable at 16 s and restore it at 19 s. Watch which return lift the headline Call uses, and how long the caller waits for the primary query. Then keep the compact circuit and fit a second cable to the warm **reader-2**. Compare the same ticket after cutting its original reader cable. [Measured runs](../campaign-playtest-report.md#everything-app--build-the-launch-briefing)

## Run the briefing Calls in parallel

Open **Parallel study** from Roof Study. Find **app-4** and step through a **Posts + headline** ticket on **Open collection**. The **Splitter** at socket 6 sends one copy to the posts Call. The other takes the shared conveyor to the middle Filter and reaches the headline Call. The returned page uses the same conveyor and turns toward Merge. Select socket 14 while the first result waits to inspect how many requests have only one lane back. Once both arrive, Merge releases them to Pack at socket 13.

Turn off the split and replay to see the missing result. Restore it and cut the **writer** lead to stop the headline Call. For a serial comparison, carry the compact briefing from **app** to app-4 and bind its headline Call to **Headline primary**. Keep the same 240 ms deadline in the Parallel study. Try a compact replica build with an extra cable to **reader-2**. [Matched playtest](../campaign-playtest-report.md#everything-app--the-two-halves-of-the-briefing)

## What is actually running?

- The 100-building starter has a fiber entrance, two Envoy gateways, 18 Node.js hosts, nine Redis caches, four PostgreSQL primaries, eleven replicas, four backup vaults, a Kafka log, an analytics consumer, nine search indexes, nine connection gateways, nine object stores and 22 video workers. The hybrid adds a pair of site ports outside the count. Neither Pods nor cables count as buildings.
- Each gateway routes to reachable members of its own bank with the requested handler installed. The 100-building hybrid keeps 13 Node.js hosts on premises and five in the cloud. The cloud hosts start with upload, playback, feed and live-session handlers. A local host has fixed slots. A cloud pool can boot and drain additional copies. Each application building runs a shared handler configuration for its copies.
- Each PostgreSQL building serves one table or its copy. Publishing, short links, posts and locations have independent write paths. A request for two tables needs a Call and an installed route to each. A reader of the wrong table cannot substitute for a failed owner.
- Service cables take 3 ms per crossing. A site crossing adds 30 ms each way and consumes shared capacity. A writer lends two connections, with 100 ms queries and up to 150 ms waiting. A request can miss the service promise and still arrive. Select it to distinguish lateness, a stale answer and a failed delivery.
- The lab runs the fitted Intake, Belt, Filter, Call and Reply on each Node.js host. Changing the selected endpoint reveals another program on that host. See [what the modules can express](../node-platforms.md#application-logic-review). Each request goes back to the issuing Pod. One host can cache its own media while every instance shares the connected external stores.
