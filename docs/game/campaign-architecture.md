# One architecture per scenario

[Play the campaign](http://localhost:5173/campaign) · [New Grad script](scripts/grad-scenarios.md) · [Junior script](scripts/junior-scenarios.md) · [Assembly shift script](scripts/assembly-shift.md) · [Senior and Staff scripts](scripts/upper-scenarios.md)

The campaign has 20 scenarios and 95 goals. Each starts with one team, one installation and a promise to a customer. Follow the same object across the floor. When a requirement changes, run the current build first. A working solution can reveal its own limits.

**Next goal** carries forward the player's components, routes, placement and settings. A new measurement starts the clock and workload for that requirement. The team keeps its architecture between goals. In-flight requests, database contents and incurred costs belong to their own measurement. **Targets** shows the new contract, including limits that replace the previous ones.

**Scenarios** resumes the first unfinished goal in a row. Numbered shortcuts and search open a specific goal. Each visited goal keeps an independent checkpoint, so returning to an earlier solution preserves later work. A new goal inherits the closest earlier build available in the scenario. A cold start uses a prepared design. **Starter** and **Undo** let the player make a comparison.

The first eight installations open on programmable Node.js roofs or their service floors. The remaining installations use the same simulation clock and vary the surface the player edits. A change to disk ownership belongs on the ring, a scheduling request on the Pod deck and a queue filter on the actual broker. [Follow the current playthrough](campaign-playtest-report.md#long-running-campaign).

## New Grad · 5 scenarios, 24 goals

| Installation | Goals | What changes |
| --- | ---: | --- |
| [Rae’s kit service](http://localhost:5173/campaign?chapter=kit-service) | 4 | Route saves and pickups through the [Node.js roof](node-platforms.md#programming-the-roof). Collect the new nozzle at B. Keep the edit visible through a stream of reads and a simultaneous rush. |
| [The blueprint depot](http://localhost:5173/campaign?chapter=blueprint-depot) | 5 | [Query cone plans](node-platforms.md#one-package-per-row) from an engine drawing. Handle three readers and four refits. Fit two keys to SQL and choose an index for the return flight. |
| [Six launch crews](http://localhost:5173/campaign?chapter=launch-crews) | 6 | Assemble six rockets. Revise a shared nozzle and tank. Supply repairs first and race a second edit against the launch window. |
| [The museum’s launch tickets](http://localhost:5173/campaign?chapter=museum-tickets) | 5 | Serve one printed ticket, replace the exhibit, preserve both editions, then fit three exhibits on two shelves as the tour changes. |
| [Launch replays](http://localhost:5173/campaign?chapter=launch-replays) | 4 | Ship previews and HD files. Double the audience, lose a public uplink and meet two deadlines at the archive. |

## Junior · 7 scenarios, 30 goals

| Installation | Goals | What changes |
| --- | ---: | --- |
| [The launch uplink](http://localhost:5173/campaign?chapter=launch-uplink) | 4 | Smooth arrivals become a burst. The grant shrinks. Crews now read the same kits before and after an edit. |
| [The review room](http://localhost:5173/campaign?chapter=review-room) | 4 | Short previews compete with noninterruptible renders. Reviewers arrive early, then an extra final and a budget cut change when a worker can lend a slot. |
| [Two launch sites](http://localhost:5173/campaign?chapter=two-launch-sites) | 4 | Drafts become flight records. Confirm at two sites, handle a cut and lose the writer before its lease expires. |
| [The fifth disk](http://localhost:5173/campaign?chapter=fifth-disk) | 4 | Minimize moves among 800 plans, balance the owners, copy during edits and bring the cutover forward to 9 s. |
| [Assembly shift](http://localhost:5173/campaign?chapter=assembly-shift) | 4 | Split ten slots between Pod width and count. Ship one kit, ten kits, a leader with three followers and a late convoy. |
| [Launch control](http://localhost:5173/campaign?chapter=launch-control) | 6 | Serve Sky from two hosts. Lose a host, then a power zone. Rent for a scheduled peak, two separated peaks and a final outage during launch preparations. |
| [Recovery line](http://localhost:5173/campaign?chapter=recovery-line) | 4 | Keep rescue kits through a restart, Pod replacement and loss of a host. Trace a missing drawing to its refused save, then rent the spare on a tighter budget. |

## Senior · 3 scenarios, 16 goals

| Installation | Goals | What changes |
| --- | ---: | --- |
| [Launch archive](http://localhost:5173/campaign?chapter=launch-archive) | 6 | Serve and save builds. Issue fast receipts, absorb one hot model, count launches, handle two outages and finish every accepted job before close. |
| [Launch screenings](http://localhost:5173/campaign?chapter=launch-screenings) | 5 | Render six masters. Add visitor exports and logs. Two pairs of orders arrive late. Spot capacity disappears during a cheaper screening. A logging agent restarts during a full house. |
| [Mission relay](http://localhost:5173/campaign?chapter=mission-relay) | 5 | Lose an entrance and then a region. Fetch a signed edition from East during a network fault. Sustain 200 reads/s on a limited lease. A 230/s broadcast forces spillover through the private link. |

## Staff · 5 scenarios, 25 goals

| Installation | Goals | What changes |
| --- | ---: | --- |
| [Control room](http://localhost:5173/campaign?chapter=control-room) | 4 | Share reviewers between routine and urgent work. Make progress visible to callers, stay inside a provider limit and recover interrupted reviews. |
| [Flight computer](http://localhost:5173/campaign?chapter=flight-computer) | 4 | Serve short questions and long summaries. Lose a GPU slot, rehearse on a smaller budget, then meet first-token and completion deadlines together. |
| [Fleet contract](http://localhost:5173/campaign?chapter=fleet-contract) | 4 | Plan six months, absorb a spending cut, compare three forecasts and cover a year of demand including the closing cost of renewed capacity. |
| [Moonshot](http://localhost:5173/campaign?chapter=moonshot) | 6 | Serve Sky from two hosts, reserve places before a shortage, grow to 4,600 requests/s and survive losing a power zone. |
| [Sky prints](http://localhost:5173/campaign?chapter=sky-prints) | 7 | Wire an API to Rae’s fin table. Serve opens and prints together, replace blue fins with orange, survive a power cut and [grow the fleet](scripts/sky-prints.md) within budget. |

[Compare the failures](scaling.md) · [Watch the launch](recordings/moonshot.mp4)

## What the runs showed

The [interview framework](https://sysdesign.engineeringdeepdive.com/playbooks/interview-framework/) suggests testing a simple design with deeper follow-ups. On the floor, an effective follow-up lets a player say **what the customer would see** before pressing Run. Four examples from this campaign illustrate different kinds of pressure.

- **Correctness.** A save reaches SQLite A at version 2. On the [repaired Filter route](campaign-playtest-report.md#raes-kit-service), B replies in 49.25 ms with version 1. Even a fast answer can contain the wrong part. With shared storage the one-lane build then delivers only 4 of 14 on time. Two lanes clear that workload but miss two of the next 22. Limiting open connections brings all 22 home.
- **Query size.** In [The blueprint depot](campaign-playtest-report.md#the-blueprint-depot) the same scan of twelve plans can send twelve packages, three correct packages or three with only one fit. Later, a second key can eliminate incompatible plans before the limit. Two indexes send the same five plans after checking 20 or 11 rows.
- **Unexpected demand.** Two five-slot workers can meet the paired departures. When four kits arrive late, the same team returns three of five. Ten one-slot workers return just one. Five two-slot workers deliver all five, with the leader at 8,076 ms against 8,100 ms. Extra requested Pods can stay pending without invalidating a successful delivery.
- **Failure and cost.** In Launch control, booting on demand clears the two peaks at 97.23% for 6.98 credits. The same plan handles only 81.02% within 200 ms in the final outage. A timed spare on independent power handles 100% for 5.52 credits.

## Reproduce and extend

The [course](../../app/src/lib/pallet/works/course.ts) composes the four ranks. The [scenario compiler](../../app/src/lib/pallet/works/scenario.ts) checks socket compatibility and unique progress keys. Existing application adapters supply the measurements. The board adapter strips the ticket before measurement. Example designs belong in playtest notes.

At seed 7143 the original study found passing designs for all 75 goals and a measured miss for each of the 58 transitions when carrying the preceding example. Other passing designs can anticipate a later goal. Player comprehension and difficulty still need observation with new players.

From `app/` run `npm test` and `npm run check`. Start `npm run dev`, open `/campaign` with fresh progress and play through the installation. Reuse the passing layout on the next demand, inspect the receipt and change one constraint at a time. Check direct entry, rank changes and resume after a reload. Use `/tutorial` to check guided construction independently.

The new campaign uses `moon-rocket-campaign-v2`. [Earlier workshop links](http://localhost:5173/campaign?chapter=first-server&goal=1) still reach the old boards and their v1 progress. Rae’s kit service and The blueprint depot use new checkpoint keys for the roof puzzles. An old completion cannot skip a new puzzle. The Tutorial and labs keep separate saves.
