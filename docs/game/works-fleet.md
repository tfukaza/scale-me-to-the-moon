# Hosts, seasons and moving keys

## Design before construction

These ten [Junior chapters](construction-junior.md) put three different questions on the same factory floor. What fits on a machine? How long should it be rented? When is it safe to route work to a new owner? The original read and write models alone cannot answer them. Keep the existing engine mechanisms and expose their physical inputs as pins.

| Layer | Existing parts | Changes for this transfer |
|---|---|---|
| Engine | [InfrastructureRun](../../app/src/lib/game/infrastructure/runtime.ts), [portfolio](../../app/src/lib/game/resources/portfolio.ts), [ServiceFlow](../../app/src/lib/game/resources/service-line.ts), [Ownership](../../app/src/lib/game/resources/ownership.ts), [StorageRun](../../app/src/lib/game/resources/storage-run.ts) and [Migration](../../app/src/lib/game/resources/migration.ts) | None. Keep simulated time, queues, routing, ledger, failure handling and measured results in their existing owners. |
| Application | Host plans, seasonal policies, installation schedules and typed migration commands | Resolve physical pins to fields on a fresh plan. Run one simulation. Emit dated marks from its traffic, snapshots or ledger. Resolve grading targets after measuring. A pin value never passes on its own. |
| Scenario | [Cluster demands](../../app/src/lib/campaign/infrastructure.ts), [rental forecasts](../../app/src/lib/campaign/seasons.ts), [redirect data](../../app/src/lib/campaign/growth-design.ts) and [migration traffic](../../app/src/lib/campaign/migration-profile.ts) | Supply fixtures, prompts, sockets, target readings and deadlines. Keep curriculum IDs for navigation only. |

Each pin controls one resource, routing rule or dated command. Host pressure can come from renders or web requests. The same forecast controls can supply payroll or meals. Copy and catch-up work on opaque keys. Use a second key set in tests to distinguish the mechanism from the story.

### Placement

* **The shared machine.** Trace one urgent file against the first deadline. Keep ten units fixed. Compare the number of units per FFmpeg Pod with the number of independent Pods when ten files arrive. Identify a job waiting while the first is in service.
* **Keep three running.** Compare replicas before and after losing a host. Then remove a power zone. Identify two machines that disappear together even though they have separate capacity.
* **Where did the data go?** Write seat 17. Follow that row through a crash, Pod replacement and a new host. A surviving volume might have no compatible host.
* **Opening night.** Compare planned and reactive boot times. Track requested, pending and ready Pods before the sale. Reconsider the schedule for an unexpected encore.

### Calendar

* **Room to grow.** Work backward from day four. Is a machine that finishes booting at opening already serving customers? Compare a day of unmet demand with idle spend.
* **The second rush.** A second lunch spike follows a single quiet day. Compare the second boot with keeping the first fleet. Check both admission and completed deliveries.
* **Buy or rent?** Follow the same host through a five-day job and a quarter of steady work. Separate delivery from ordering. Check who pays for work while the machines are in transit.
* **The hosting bill.** Compare a contract covering the daily baseline with one covering payroll peaks. Watch unused coverage expire and measure the remaining rental bill and completed work.

### Keys

* **The hash ring.** Predict which owner takes one key when a fifth server joins. Compare moved rows with the load on the busiest and quietest machines. During the live copy inspect the version changed after the snapshot.
* **Growing pains.** Apply the same decisions to three original servers with less time. Schedule a copy, replay, verification and switch against the rush. Compare a stale cutover, one completed too late and a verified one with enough customer capacity.

### Transfer limits

A placement pin abstracts routine installation and wiring. A timed pin records a command before playback, so a player can compare attempts at identical simulated times. This removes live dexterity and mid-attempt improvisation. The original teaching question about the order and timing of a copy remains. Seasonal work is accounted for hourly, including fractional host equivalents. A daily mark summarizes the ledger and does not represent one real customer. All rates and delays are simulated assumptions.

## What the transfer preserved

I replayed each of the [17 goals](../../app/src/lib/pallet/works/fleet.ts) on its starter and a [passing pin arrangement](../../app/src/lib/pallet/works/__tests__/fleet-wins.ts) at seed 7143. Every starter failed. Every passing design also passed at 4919. The [tests](../../app/src/lib/pallet/works/__tests__/fleet.test.ts) compare marks after renaming inputs and removing targets. The 25 fleet checks and the engine, profile and simulation boundary checks passed. These are headless results.

| Experiment | Matched observation | What to inspect |
|---|---|---|
| One file and ten files | One file fell from 11,004 to 6,004 ms. Ten files improved from 3 finished to 10 at the same 6.20 credits. | Match each actual queue wait to its file leaving for a worker. |
| Host and zone outage | Timely replies rose from 48.46% to 96.92% on host loss and from 30.67% to 97.16% on zone loss. | Count powered copies in the failed zone. |
| Seat 17 | The process restart kept the booking. Pod replacement lost a local row. A volume restored both reads. A cross-zone spare recovered zero rows. | Compare the detached disk and the empty replacement. |
| Timed and reactive rental | The first sale improved from 36.95% to 99.90%. The encore improved from 30.64% to 78.54%. | Compare peak demand against pending Pods. |
| Day-four opening | Six hours of lead left one hour of shortage. Seven eliminated it with the same requested Pods. | Follow the rental through boot and app startup. |
| Lunch orders | Service rose from 97.01% to 99.25% for 15 more credits. | Check host starts across both waves and the intervening idle day. |
| Rentals and contracts | Releasing the short lease sooner saved 32 credits. Four purchases cost 2,388 credits over the quarter. Four commitments cost 1,800. Both passed. | Follow the order on day one to its day-fifteen arrival. |
| Payroll | A contract and immediate idle release cost about 1,994.43 credits with 98.76% delivered. Assigning only half the work to workers kept intake above 98% but dropped publication below 98%. | Compare admission and delivery separately. |
| Four to five disks | Remainder routing reassigns 645 keys. One marker reassigns 89 with spread 141. Several markers reassign 188 with spread 53. An early replay left one stale key. | Compare the probe version at both owners. |
| Three to four disks | The verified switch at 11 s moved 216 keys with 99.85% timely redirects. At 23 s the data was correct but the change missed the rush. | Read the switch result alongside the deadline. |

The two seasonal service lines have Node.js, RabbitMQ, Celery and PostgreSQL prewired with buffer eight. Players still choose the API and worker split. Cost and publication come from the shared service plan. The static ownership previews keep the timing controls parked until the live goal. Copy starts at one second on a prewired spare and the transfer rate is per 100 ms tick. The movement and spread previews grade ownership, while the live run grades actual copies, deadlines, lost versions and replies. Host readiness is sampled one millisecond after each controller tick. Key versions are sampled at 100 ms boundaries. Daily totals are read at day close.
