# The v0.3 campaign

Choose **Play campaign** on the title screen or [open the floor](http://127.0.0.1:5197/campaign). The opening order is a nozzle replacement. One loaded pallet arrives at 0 ms. Empty ones follow at 75 and 140 ms. The crew needs a receipt and two copies of the revised kit. Each has its own 80 ms deadline.

## Playing the floor

- Tap a cable socket and its highlighted destination, or drag between machines. The length of the drawn fiber has no effect on latency.
- In the Node.js deck, drag a module into a socket or tap both in either order. The two pallet paths share a return gate. The machines can receive and store a part even when the reply never reaches the crew.
- Adjust a lane with **−** and **+**. At [Dispatch](http://127.0.0.1:5197/campaign?chapter=dispatch), each part under RabbitMQ is one turn in the repeating pickup order. Tap it to exchange the tank and nozzle. The split red band marks urgent jobs. Routine jobs have a solid teal band.
- Use **Run** to follow the work or **Finish** to see the outcome. Tap the pallet to compare the order, the delivery and, when available, the stored input. A cross marks the observed miss. Trace the shipment to find its cause.
- Tap a machine for its other sockets. **How it works** explains the selected control. **Alt** or the layers button shows fitted settings. **Targets** holds the full brief, measurements and receipts.
- Continue from the same board after a reload. **Starter** only resets the current layout and **Undo** restores it. On the same equipment, the next goal inherits the last placement unless you already tried that goal. The browser stores progress under `moon-rocket-campaign-v1`. When storage is blocked, play continues in the current tab.

| Rank | Chapters | Goals | A decision to observe |
| --- | ---: | ---: | --- |
| New Grad | 19 | 36 | Does the writer see the latest kit when other reads come from a replica? |
| Junior | 25 | 52 | Should popular parts be copied to every box before pickup or assembled when requested? |
| Senior | 6 | 15 | Can the encoders finish every acknowledged package before closing while the site keeps serving reads? |
| Staff | 6 | 13 | Which checkpoints survive a crash, and when can the crew observe that recovery? |

Complete the 116 required goals in any order. **Chapters** can return to the first unfinished one. Optional shifts and practice labs do not increase this count. **Scenarios** and **Play Tutorial** on the title screen still open the earlier game with separate saves.

## Two ways to learn the same operation

[The CPU lab](http://127.0.0.1:5197/campaign?chapter=night&goal=1&extra=1) exposes the routing and placement problem after the introductory Store and Clone exercise. Two Node.js hosts share three rented CPUs. Each socket accepts a Filter, an Assembler or an empty slot. The router can send each input type to A, B or both.

In the first load, two Assemblers on A and a Filter on B serve all six rush orders. Only one of the two maintenance orders returns on time. Move one Assembler to B **and** route packages to both hosts. All eight orders now pass with the same CPU count. In the second load, the order during B's outage changes to a search. Reconsider the Filter's failure domain. This example is useful for checking that a player understands horizontal scaling.

The individual module deck is available on the opener and two CPU shifts. Other boards expose the equipment they teach, including fiber jacks, priority slots, numeric controls, filters and policies. A general visual programming language for every policy remains a design question.

## What the player sees and what is measured

The [course](../../app/src/lib/pallet/works/course.ts) maps physical boards into syllabus order. The [shared player](../../app/src/lib/pallet/works/PalletWorks.svelte) displays placements and observations. The four operations apply to packages, blueprints and receipts. A profile maps their contents and the fitted parts to the shared engines. The renderer consumes the recorded events. A passing build is a test fixture and has no role in grading.

- The first five Senior video goals reuse the desk measurements. The final load sends six builds per second through 29 s. It requires zero unfinished and zero lost acknowledged builds at 30 s. Report refused submissions separately. Four encoder slots leave nine unfinished on the default seed. Six clear the backlog.
- The cluster and portfolio boards use the original placements, costs, forecasts and failure schedules. One optional migration rematch interrupts a host. One run can represent many days.
- The AI boards use the workload's actual queue, checkpoint and response events. Long traces show samples. The GPU service model has fixed durations, and storage machines expose two recent shelf positions. The full checks still grade the workload.

## Art direction

[Concept board](art/flight-workshop.png) · [25-second motion study](recordings/flight-workshop.mp4)

The concept board is generated reference art. Its controls and sheet metal draw on [early Mercury program imagery](https://www.nasa.gov/history/65-years-ago-nasa-formally-establishes-the-space-task-group/). The game uses original orthographic models with separate motion frames. Dark cast steel carries the weight. Nickel catches the light at the edge of each opening. The moving part reveals a read, a write, a copy, a pickup or a refusal. Small patches of enamel separate technologies.

The player can reveal settings together, inspired by [Factorio's Alt mode](https://wiki.factorio.com/Shortcut_bar), and open the pallet to inspect its contents, inspired by [shapez 2's shape viewer](https://store.steampowered.com/news/posts/?appgroupname=shapez.io&appids=1318690&enddate=1708614153&feed=steam_community_announcements).

## Repeat the playthrough

With the app development server at `http://127.0.0.1:5197`, run these from the repository root. Set `YARD_URL` for another port. The browser runner reads test fixtures from Vite and uses the visible controls to fit parts. It starts with fresh storage and verifies both failure and success at each stop, rank transitions, resume and the ending.

```sh
node tools/art/lunar/verify-campaign.mjs
node tools/art/lunar/verify-campaign.mjs --phone
node tools/art/lunar/record-campaign.mjs
```

The recording samples the live renderer at chosen simulation times. The camera framing and playback rates were set for review. The game clock and recorded outcomes are unchanged.
