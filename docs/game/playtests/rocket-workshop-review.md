# Follow one rocket order

*Scale Me to the Moon · v0.3 gameplay review · 16 December 2026*

The workshop makes queues and contention easy to feel. The weakest moment comes when a crew gets a fast reply and the player still has to open a panel to learn whether the right drawing arrived. **Let players build the space where work happens and follow one named schematic through it.** Give each part one consistent meaning. A drawing can be copied. A stock item can be reserved. A work ticket can be retried. A receipt tells the crew what the system has promised.

## Try [Launch Bay](launch-bay/index.html)

Open the [playable study](launch-bay/index.html) in a modern browser. It works offline with the files in that folder. Try the puzzle before opening the measured designs below.

[![Host A is offline. Two films have arrived at the dock and Film 01 is rendering again on B.](launch-bay/preview.jpg)](launch-bay/index.html)

A crew is waiting for six launch films. Start the run and watch the first frame develop. When host A loses power at 5 s, the unfinished image clears. RabbitMQ holds the same numbered order for another attempt. A replacement Pod can run it on B. Select a carton, worker or reel to trace that order. The viewer at the front has two step buttons. You can also press 1–6.

- Drag a striped end to extend or shrink one host. Each bay buys a GPU slot for 1.36 credits. Drag a bay across to transfer capacity between hosts at the same price.
- Drag across the six plates below Kubernetes to request parallel Pods. Blue means requested, green means ready and amber means waiting for space on this board. Each uses the fixed FFmpeg image. The scheduler picks the host. In this Job each Pod starts in one second, renders one film in 4.5 seconds and exits.
- Tap the copper cable to disconnect RabbitMQ. Run to 1 s. The Pods turn green and all six cartons stay in the queue. Drag between the two copper sockets or tap both to reconnect.
- Pause and scrub through the cut. Edits restart the recording. With the floor focused, use the arrows to select a tool, + or − to resize, Enter for the subscription and Space for playback. Z undoes an edit and R resets.

**What a cable means**

Follow the copper cable from RabbitMQ to the switch. The two blue leads serve the hosts. Green goes to the launch dock. Only copper is editable in this study. The switch is a drawing of the shared connection. It adds no extra hop, delay or failure rule. Unplugging changes the workers’ queue subscription. Kubernetes expresses the requested worker count through the plates, and the scheduler’s choice appears as real occupancy on A and B. No work passes through the blue tower.

The same order keeps its place on both racks. After an interruption, its carton returns with a red flag. A completed render fills the corresponding spindle at the launch dock. The reel, cradle and viewer use the workshop’s orthographic camera. The viewer advances only with recorded work.

<details>
<summary>Measured designs and what changes</summary>

| A bays | B bays | Parallel Pods | Films ready | Retries | Credits |
|---:|---:|---:|---:|---:|---:|
| 2 | 1 | 3 | 3 / 6 | 2 | 6.80 |
| 2 | 2 | 3 | 5 / 6 | 2 | 8.16 |
| 1 | 2 | 3 | 6 / 6 | 1 | 6.80 |
| 2 | 2 | 4 | 6 / 6 | 2 | 8.16 |

The first three builds request the same number of Pods. With two bays on each host the scheduler puts the third Pod on A. Both of A’s workers lose their almost-finished renders. Moving one bay from A to B on the starter puts two of the three workers on B, which finishes its first pair at 5.504 s. Both winning designs deliver the last film at 17.504 s.

</details>

This is a standalone interaction study with 224 recorded layouts. It uses the [shared infrastructure simulation](../../../app/src/lib/game/infrastructure/runtime.ts) and the [Overnight Farm](../../../app/src/lib/pallet/works/advanced-fleet-cluster.ts#L70) workload at seed 7143. I changed the scenario to two warm owned GPU hosts, a power cut on A from 5–12 s and an 8.16-credit budget. A takes eight seconds to restart. The fixed Apps host costs 2.72 credits. RabbitMQ receives six requests at 1 s. Transfer takes 4 ms. The deadline is 18 s. All 224 recordings match uninterrupted runs, and 11 pass. Display numbers follow admission order. The filmstrip illustrates progress. The engine measures completed work, without encoding actual video. Run the [recording script](launch-bay/record.cjs) with Node to rebuild the study from the game assets and simulation. To change the 3D models, run the [film](launch-bay/bake-film.mjs) and [viewer](launch-bay/bake-viewer.mjs) scripts first. Both support `--verify`.

## Make the host something players build

Apply this approach next to [A safe release](http://localhost:5173/campaign?chapter=release-day). Two app Pods serve blueprint requests. A new release arrives at 5 s. The crew needs v2.

1. **Drag out a host footprint** on the deck. Snap to the offered capacity sizes and show the price beside the moving edge. Every new bay should buy usable capacity. Make resizing a design edit before the run. Offer tap and keyboard controls for the same move.
2. **Build a Pod template.** Put the app’s versioned [image](https://kubernetes.io/docs/concepts/containers/images/) in the template. That image packages the app and its dependencies. Show each running instance as a container inside a [Pod](https://kubernetes.io/docs/concepts/workloads/pods/). Clip a logging sidecar alongside the app and show both consuming room together.
3. **Set the number of copies** by dragging out replicas on the workload. Let the [scheduler](https://kubernetes.io/docs/concepts/scheduling-eviction/kube-scheduler/) place each whole Pod on an eligible host. Leave a pending outline beside a full host with its missing requirement. Keep a running Pod that fails [readiness](https://kubernetes.io/docs/concepts/workloads/pods/probes/) in its bay with the route closed.
4. **Run and inspect the handoff.** Put the serving version on each reply. Let a player pause, select a crew’s late or incorrect delivery, and jump straight to the responsible bay. Reserve the dashboard for exact totals, costs and comparisons.

In an 18 s replay with two main Pods, no trial traffic and a rollout at 5 s, **all three designs answered 100% on time**. The target also required 1,100 later v2 replies.

| Host | Release | Later v2 replies | What to show |
|---|---|---:|---|
| 2 slots | v2 | 0 | Replacement waiting outside a full host |
| 3 slots | v3 | 0 | Replacement inside, failing readiness |
| 3 slots | v2 | 1,400 | Replacement taking requests as v1 drains |

The test for the design is whether a player can explain the two failures while paused, before opening a chart. During the review the game agent moved [Hardware and Purchase](../../../app/src/lib/pallet/works/advanced-fleet-cluster.ts#L102) onto the host and put the parallelism stamps and [toleration](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/) on the Job template. Launch Bay shares the [plate renderer](../../../app/src/lib/pallet/works/pod-panel.ts) with the game. A matching badge lets the Pod compete for a bay. The badge cannot create a GPU or an empty slot.

## Give workers a visible job

Move [Preview rush](http://localhost:5173/tutorial?lesson=kits/render-farm/2/extra) up from lesson 20. First let a 500 ms render block a 20 ms lookup on Node.js. Then let the player connect Blender to RabbitMQ. A worker performs the render. A slot lets one job run at a time on this board.

With either one or two Blender slots, all four lookups arrived on time. The second slot cut preview #7’s wait before service from 780 to 22 ms. Its total fell from 1,280 to 522 ms against a 1,060 ms deadline. Show the waiting order, the occupied slot and the finished preview. The first build used a cone for both input and output. The game agent has since given the [finished preview](../../../app/src/lib/pallet/works/local-labs.ts#L27) a distinct film image. Keep the drawing number visible across retries.

In [Six launch masters](http://localhost:5173/campaign?chapter=overnight-farm), three Pods on one Spot host lose capacity together. Three of six finish by 18 s. Two Pods on an Owned host finish all six. Highlight both the interrupted job that recovered and one that missed the launch. In the first review, changing the Pod count also changed the first customer number from #5 to #8. The game agent separated the [customer numbers](../../../app/src/lib/pallet/works/fleet-orders.ts) from internal IDs during the review. I rechecked that orders 1–6 stayed consistent on the CPU starter and the three-Pod GPU build. Keep those numbers on the cargo, even after a retry. In this game the queue reoffers interrupted work. The [Kubernetes Job](https://kubernetes.io/docs/concepts/workloads/controllers/job/) manages Pods and successful completions. A queue pickup and a Pod placement deserve different cues.

## Make shared space and storage matter

[The export queue](http://localhost:5173/campaign?chapter=overnight-farm&goal=2) runs three parallel Pods on owned GPU capacity and starts an export worker every 5 s in these comparisons. All three designs finish all ten packages in 20 s.

| App host | Logging | Timely replies | Logged out of 3,400 | Credits |
|---|---|---:|---:|---:|
| 5 slots | Sidecars | 88.94% | 3,024 | 7.7 |
| 5 slots | DaemonSet | 100% | 3,400 | 7.7 |
| 7 slots | Sidecars | 100% | 3,400 | 9.1 |

Let players attach a logger to every app Pod or use a [DaemonSet](https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/) for one per eligible host. Show the space each takes. Both approaches can win. Slot sizes and prices are game rules. In the release board, identify the image version on the running software and the drawing revision on the cargo. [The current replay](../../../app/src/lib/pallet/works/advanced-fleet-run.ts#L332) uses the served version for both. Explain when the drawing is bundled with the release.

In [Find package 17](http://localhost:5173/campaign?chapter=recover-data), save the capsule and array at 2 s. A process crashes at 4 s and the Pod disappears at 7 s. Local storage serves one of two reads. Volume serves both. Call Local “Pod scratch” and Volume “Persistent disk”. The temporary storage here lasts for the lifetime of a Pod. It represents a Pod-scoped volume. A container’s writable filesystem has a different lifetime. Keep the persistent disk and its label visible when the Pod disappears. Show the replacement mounting it. Distinguish storage tied to a Pod from a [persistent volume](https://kubernetes.io/docs/concepts/storage/volumes/).

## Make the rocket the reason to care

Promote [One shared nozzle](http://localhost:5173/campaign?chapter=product-catalog&goal=2&extra=1) and its two companion puzzles. The seven editable rocket recipe boards are all extras. Copying the nozzle rewrote two engines and six plans. Saving took 71 ms and the last rocket arrived in 176 ms. Changing only the nozzle to a key brought the save down to 15 ms while delivery rose to 232 ms. The crew allowed 15 ms to save and 240 ms to deliver. Only the second design met both deadlines. The cost of a lookup becomes tangible.

In [Rae checks her work](http://localhost:5173/campaign?chapter=morning-edition&goal=2), the replica returns old fins in 53 ms. Routing receipt holders to the primary returns the new nozzle in the same 53 ms, moving the score from 7/8 to 8/8. Sending everyone to the primary gives Rae the right nozzle in 80 ms, 16 ms late. [Fresh readbacks](../../../app/src/lib/pallet/works/path.ts#L195) scores zero for both the late and stale designs. Show a revision stamp and a separate clock mark.

Only 7 of 116 base goals supply a custom [folded ticket](../../../app/src/lib/pallet/works/PalletWorks.svelte#L1549). Replace “Correct in time ≥ 8” with “Rae needs her new nozzle. Visitors can use either revision. 64 ms each.” The old picker hid a nozzle handoff under Guestbook. The development agent updated the [chapter index](../../../app/src/lib/pallet/works/chapter-index.ts) during this review. I confirmed that Guestbook now brings up The overnight handoff, and Kubernetes finds eight chapters across ranks. The old series names still appear underneath. Keep them searchable and use workshop names for the visible series. Keep other client stories in Scenarios. Use stamped slips for payment and progress indicators for text generation. For instance, the [inference queue](../../../app/src/lib/pallet/works/staff-ai.ts#L301) uses tanks for long summaries. Label the customer task “Summarize the tank inspection” and show tokens as progress.

## Smallest next change

Give Rae one order number and a drawing revision. Let her save the drawing, request its preview and pick up the matching output. Reuse that order in a host failure. Watch a new player explain which job was retried, which worker finished it and why another worker on A would fail too. If they can do that from the paused deck, the visuals are teaching the system.

## What I checked

I inspected the current Tutorial, Campaign and Scenarios entry points. Browser samples included Guestbook, Worker eligibility, Find package 17, One shared nozzle and the earlier [Shared machine lesson](http://localhost:5173/workshops/junior/shared-machine), which already explains containers. The review team also checked Preview rush and Dispatch, replayed the 116 Campaign reference designs and tried all 16 recipe layouts in each of three shifts. All 376 targeted tests passed across 16 files including engine rules, simulation profiles, Pod placement and cable geometry. I tested dragging, moving a bay, stamping, reconnecting, undoing, pausing, resizing and keyboard edits in Chromium across seven viewport and density combinations. I also checked reel and carton selection, copper plugs, the cable itself and short-screen scrolling with touch emulation. At a device pixel ratio of 2.625, moving artwork stayed aligned in 3 by 3 physical pixel blocks before and after a resize. These were agent playtests, with no independent human participants. The launch study is separate from the release game and its saves. Image selection, editable sidecars, storage mounts and rolling releases are follow-up proposals.
