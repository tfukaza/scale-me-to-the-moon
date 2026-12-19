# The spare nozzle

*Senior Campaign. [Open The spare nozzle](http://localhost:5173/campaign?chapter=nozzle-reservations&goal=1).*

Can a crew cancel a reserved nozzle, free it for the next pilot and get exactly one refund when payments and replies can fail independently?

You run the parts desk at Meridian Launch Works. Rae prepaid $60 on booking 82. The $20 bench fee is settled, and each of two nozzle reservations carries a refundable $20 deposit. Rae still needs one nozzle for launch, but a schedule change means she can give up the spare. Bo is waiting for that exact nozzle. Follow its serial from Rae’s reservation to Bo’s pickup and follow Rae’s $20 separately.

## Back on the shelf

Rae cancels the spare. The stock screen changes, then the desk connection drops before she gets a reply. Bo asks for the nozzle while Rae checks the booking from another terminal. Which record should tell each of them who can pick it up?

Try the same interruption with two independent writes and with a transaction. If the interruption ends the transaction before commit, both screens should still show the old reservation. After Rae retries and the cancellation commits, Bo can reserve the nozzle and Rae can see that the refund is pending. The pickup crew needs one valid reservation for that serial. Rae needs her other nozzle to stay reserved and the desk to owe her exactly $20.

## The desk restarts

Rae’s cancellation now commits before Node.js goes offline. Bo can take the nozzle, but the worker has received no refund job. Rae closes the terminal after seeing that her cancellation was accepted. Who will remember the unfinished refund when the desk comes back up?

Compare the broker’s queue with the reservation after restart. Sending a job after committing a cancellation leaves a gap if the desk stops between those steps. Durable pending work gives the replacement something to find, but it still needs a reader to pick it up. Bo still needs his nozzle. Rae opens the booking again before cutoff and needs to see the refund confirmation without submitting another cancellation.

## The missing answer

The worker sends the refund to the settlement office. One request disappears on the way out. Another reaches the office, where $20 is refunded, but its reply never makes it back. Both attempts look like silence to the worker. Follow the cable in each direction and check when the first refund receipt appears at the settlement office.

If the same request comes back under a new identifier, the office can treat it as another $20 refund. If it comes back with the same identifier, the office can return the original receipt. Which identifier can a replacement worker recover? Rae should see one confirmed $20 refund, and Bo’s pickup should go through while the desk waits for the payment reply.

## Two refunds before cutoff

Rae cancels her remaining nozzle later in the shift. That line has its own $20 deposit. Other crews cancel in the same window, the settlement link drops some requests and replies, and a worker restarts with a refund result still unrecorded at the desk.

Rae needs two distinct $20 confirmations from booking 82. If the desk uses one identifier for the entire booking, her second refund may disappear behind the first. If the desk invents an identifier on each attempt, a missing reply can pay her twice for one nozzle. Keep the pickup stock accurate and get the correct confirmations back before cutoff. Compare the provider calls spent by retrying quickly with the time crews wait when the desk backs off or checks status first.

At the end, explain which changes the reservation transaction could roll back, which work a replacement worker found, and how the settlement office recognized a repeat. Rae started at $60 and is left with the $20 bench fee after two confirmed refunds. Another crew could pick up each released nozzle without waiting for the banking reply.

## Author notes

The player chooses the boundary of the local write, how pending work reaches a replacement worker, which identity follows an effect through retries, and how to spend a limited number of provider calls. The earlier *Missing receipt* exercise introduces late acknowledgement and receipt reuse. *The orbital exchange* introduces local rollback. This scenario adds a separate owner of the payment effect and makes releasing the physical part independent of confirming the refund. Its opening comparison also works on direct entry. [Missing receipt](http://localhost:5173/campaign?chapter=receipts) · [The orbital exchange](http://localhost:5173/campaign?chapter=marketplace)

Keep the same installation across shifts. Prewire the public fiber, resizable Node.js platform, PostgreSQL vault, RabbitMQ and Celery. Give the settlement office a preconfigured Node.js service and its own PostgreSQL ledger, reached through a private fiber from the worker. Reuse their registered gallery models and cable pulses. Fit separate calls for local writes, work submission or recovery, and settlement. Make the write boundary, field bound as the effect key, acknowledgement point and retry spacing editable where those decisions run. The settlement office owns its operation contract. Stock movements show the actual nozzle and serial. Payment work shows a request or receipt on its own path, with no trip through the stock handoff.

| Shift | Workload and pressure | Measured promise |
| --- | --- | --- |
| Back on the shelf | Two reservations on booking 82. Cancel one line, interrupt the local write before commit, then let the client retry. Bo requests the released serial. | At the interruption, no partly applied cancellation. At cutoff, one released and reassigned serial, one untouched reservation, one $20 refund. |
| The desk restarts | Same valid cancellation and pickup. Place a timed process restart in the reference build’s gap between local commit and first publish. Provider link is reliable. | The refund completes and is confirmed with no second cancellation from Rae. Earlier stock and refund promises still apply. |
| The missing answer | Keep restart recovery. Use two separate authorized cancellations to expose an outbound loss and a return loss on the provider link. The reference run uses fixed fault inputs or a fixed seed selected from the shared transport trace. | Each valid line has one $20 refund. A lost outbound attempt performs no provider work. A lost return can leave a provider receipt while the customer still sees Pending. |
| Two refunds before cutoff | Rae cancels both lines at different times. Add two cancellations for other crews, a duplicate submission of one existing intent, one worker restart, and opt-in seeded packet loss on both directions of the provider link. | Four correct refunds and four delivered confirmations, zero extra refunds and zero incorrect stock assignments or false confirmations. Count provider requests against a budget. |

Each cancellation has 6 s to return a confirmation. The final four refunds share a budget of 12 provider requests. The two lossy shifts use 40% loss toward settlement and 30% loss on return. Count refunds, retries and status lookups when sent, including requests that are lost in flight. A cutoff can fail the customer promise while the provider ledger still shows a valid payment.

Use the shared customer model with one visit per cancellation intent. A retry and a status check share that visit. Determine eligibility and the refundable amount from the booking fixture and valid cancellation intents independently of the player’s current records. Evaluate each refund by booking line, amount, provider commit and actual customer delivery at cutoff. Two payments on one line and zero on another fail even when their sum is correct. Count the duplicate submission as another attempt on the original intent. A Pending reply carries no claim that funds moved.

## Shared operations and evidence

- Reuse the engine clock, record store, broker acknowledgement and retry rules, worker slots, and transport loss rule. The scenario declares bookings, cancellation and pickup arrivals, incident timing, loss profiles and goals. Each measurement uses fresh workload state and the player’s current installation.
- Extend the shared store operation to commit the cancellation, stock release and durable work intent together in the local transaction. The desk can recover an intent through a transactional outbox and relay or through a worker that scans durable pending records. Both solutions must actually claim and deliver work. Duplicate delivery must remain safe. A database abort discards uncommitted changes. A completed charge stays in the settlement ledger, and a refund is a new, compensating entry against that charge. [PostgreSQL transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html) · [Transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) · [Saga compensation](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html)
- Give the simulated settlement service a durable result keyed by a stable effect ID, with the charge, line and amount bound to the original request. A matching replay returns that result. Reuse of the same key with a different payload is a rejection. The provider limits total partial refunds to the original charge, so two incorrect $20 refunds can still fit within Rae’s $60 charge. For this scenario the provider keeps receipts for the whole measurement and an authoritative lookup can read the result by effect ID. [Idempotent requests](https://docs.stripe.com/api/idempotent_requests) · [Partial refunds](https://docs.stripe.com/api/refunds/create)
- Keep stock release, provider commit, local confirmation and delivery to the pilot separately visible. A lost request leaves no provider commit. A lost reply can leave a provider commit and a pending local record. The worker learns about silence at its timeout. An authoritative status read or a repeated request with the same effect ID can recover the result. Treat an absent receipt as unresolved while another attempt could still be in flight.

## Playtest evidence

On seed 7143, split writes left one partial cancellation and a one-shot publish stranded the refund after restart. In The missing answer, a dropped reply made a retry with an attempt key pay Rae twice. A dropped outbound packet on Mira’s refund reached no ledger operation. Both refunds settled with a stable cancellation-line key. In the final shift, the booking key settled three of four refunds. The reference installation returned both nozzles and confirmed all four refunds with six provider requests and no extra payments. A pending scan with an 800 ms retry interval and a status check before reissuing also passed on that seed.

The engine suite exercises the durable handoff with an archive publication and checks guaranteed drops, mixed seeded loss, restart, and the difference between a lost write and a lost receipt. In the browser, the installation carried through goals one to four. The final run passed at 390 × 844 with 1.25 device pixel ratio. Customers grouped Rae’s two completed visits under one person.

The released serial, lost request, lost reply and receipt reuse are replay stops. The gallery models and cable sprites come from the existing stock, worker and Node.js floors.
