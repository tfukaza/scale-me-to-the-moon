# What happens after a save?

[Blueprint library](blueprint-library.md) · [Customer expectations](user-system.md) · [Current Campaign](campaign-architecture.md)

**Proposed mechanics for the blueprint library.** Start by letting one pilot keep using the same plan throughout a shift. Then give the player three decisions. What happens when a lookup comes back empty? Is this edit still safe to commit? Which changes must become visible together?

Today the [replacement experiment](../../app/src/lib/pallet/works/assembly-save.ts) seeds a row for each trial. The [Join experiment](../../app/src/routes/preview/blueprint-library/endpoints/study.ts) queries a separate snapshot. Connect these on one installation. Save a twin engine, change its pipe, open it from another port, ask for the whole ship, then delete the plan and try the old ticket. Each request sees what the earlier operations actually committed. Keep the installed equipment across goals and start a fresh deterministic run for each measurement.

## 1. Give an answer somewhere to go

On Node.js, fit machines edge to edge. Each outcome leaves on a short belt. Keep cables between buildings. The [Node.js preview](node-platforms.md#programming-the-roof) lets a Call send Found and Miss down the same belt or separate them. The Filter can then test the actual value on the pallet and route Match and Else independently. An unanswered call needs a measured timeout or failure before the third outcome below can fire.

```text
Find the preview for Moth, revision 4
  ├─ Found       → return the matching preview
  ├─ No match    → submit a render job and return its ticket
  └─ Unavailable → report the failure or try another source
```

**The puzzle is three orders and three finished previews.** The departure board looks complete. Slide the two sets of tickets together.

| Requested | On the shelf | Match by ship | Match by ship and revision |
| --- | --- | --- | --- |
| Moth 4 | Moth 3 | Yes, wrong version | Missing |
| Kite 2 | Kite 2 | Yes | Yes |
| Finch 1 | Finch 1 | Yes | Yes |

I ran both key selections through the existing [equality join](../../app/src/lib/game/resources/package-store.ts). The first paired all three rows, including the stale Moth. The second returned two pairs. Give the unpaired **original request** its own exit so the player can send it to a worker. An inner join followed by a check for unequal versions also misses the case where the shelf has no Moth at all. [PostgreSQL outer joins](https://www.postgresql.org/docs/current/queries-table-expressions.html#QUERIES-JOIN) preserve unmatched rows.

A missing preview can trigger a job. An unreadable preview store must not create a new job for every caller. And a plan with an intentionally empty valve is a successful read. Make players predict which belt will move in each case.

Reuse [Filter and Router](../../app/src/lib/pallet/works/kit-path.ts), [linked reads](../../app/src/lib/game/resources/linked-read.ts) and worker tickets. Extend the shared operation result with the original unmatched input and the reason. Keep the grader’s private expected answer out of the circuit. The same exits work for a missing thumbnail or an address lookup.

## 2. Fit a revision check where a write becomes final

Rae opens Moth revision 4 on two terminals. It has a purple pipe and no valve. At one terminal she changes the pipe to green. At the other she adds an orange valve to the old drawing. Both send full replacements. Should both get a “Saved” receipt?

**Measured experiment.** I supplied two ordinary writes to the existing [field database simulator](../../app/src/lib/factory/field-db/session.ts) using its [declarative conditions](../../app/src/lib/factory/field-db/rules.ts). Both requests require the stored revision to equal 4. They arrive at 100 and 110 simulated ms, seed 7143. The first proposes revision 5 and the second proposes revision 6. This is a data experiment, separate from the playable preview.

| Revision check | Server reads at | Write decisions at | Replies | Final drawing | Second reply latency |
| --- | --- | --- | --- | --- | ---: |
| At read | 110, 120 | 140, 150 | Accepted, accepted | Purple pipe, orange valve | 50 ms |
| At commit | 110, 120 | 140, 150 | Accepted, declined | Green pipe, no valve | 50 ms |
| Lock by plan before reading, then check | 110, 150 | 140, 180 | Accepted, declined | Green pipe, no valve | 80 ms |

With independent requests, both reads finished before the first save committed. Move the comparison from the server intake to the database latch and replay. The stale full save now fails. The per-plan lock also works because it covers the read and the write, and the second request still checks its original revision. Simply queuing two blind overwrites would still lose the edit. Renaming the exercise, advancing in 7 ms steps and changing the expected final record left the observed writes and timings unchanged.

The first promise is **never silently erase an accepted edit**. For the follow-up, Rae must get both independent changes. A conflict alone leaves the valve unsaved. Try rereading and applying only the intended patch, or updating individual fields atomically. Next, send two incompatible changes to the same pipe. Give the player a reason to surface a conflict. Reuse the check for a shipping address and delivery instructions. [HTTP If-Match](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.1) is the corresponding client precondition.

## 3. Let the player choose what commits together

Drag one bracket around the writes on a single Postgres platform. Put the new engine row and Moth’s new engine reference inside it. Disconnect the app between writes. A second reader must get the old complete ship or the new complete ship. For a read spanning two calls, keep the referenced edition available or use one consistent snapshot. Charge the actual writes and show who waits. Also accept a single embedded row or a safe order that publishes an immutable engine before switching the reference when leftover private rows are allowed. A storage budget can make abandoned rows matter.

Now ask the desk to publish each saved revision to subscribers. Stop Node.js just after the save. The ship exists but the notice never left. Sending first risks announcing a save that failed. Let the bracket include a pending notice row in the same database. A worker can pick it up later. A lost acknowledgement may cause redelivery. Stamp the publication and recipient together so a second attempt can reuse the first effect while a genuine second publication still arrives.

Reuse [staged recipe edits](../../app/src/lib/game/resources/recipe-store.ts), [batch visibility](../../app/src/lib/game/resources/storage-access.ts) and [effect identities](../../app/src/lib/game/resources/workflow.ts). Generalize guarded multi-row commit and durable pending work. A local [transaction](https://www.postgresql.org/docs/current/tutorial-transactions.html) ends at its database boundary. The [transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) still needs a relay and duplicate handling. Check for missing, false and duplicate notices independently. Reuse for bookings and confirmation emails.

## Three follow-ups worth keeping

| Physical move | Puzzle and tradeoff | Reuse and missing rule |
| --- | --- | --- |
| Clip return addresses onto a batch tray | Four eligible requests need E7 rev 3, E8 rev 1, E7 rev 3 and E7 rev 4. Three distinct reads must fill four positions. A longer wait can fill the tray and lose an urgent customer. | Extend the [library batch](blueprint-library.md#the-ten-most-recent-rockets) across callers. Preserve each position, permission scope and deadline. Compare with direct reads. Also works for author lookups. |
| Replace Pods one at a time | A new writer accepts a valve. An old reader rejects the plan or an old editor loses its valve. Upgrade readers first, drain old writers or route compatible requests until capacity catches up. | Fit supported slots to the application image using the same [catalog](blueprint-library.md#disassemble-and-assemble). Keep the record revision separate from the format version. [Rolling updates](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/#rolling-update-deployment) make mixed versions possible. Also works for new invoice fields. |
| Close and reopen a counting tray | A launch at 990 ms reaches the log at 1,150 ms. Another at 1,010 ms arrives first. One event is replayed. Publish quickly, wait for stragglers or issue corrections. | Extend the [retained log](../../app/src/lib/game/resources/log.ts) with grouping, counting and bounded [late corrections](https://beam.apache.org/documentation/programming-guide/#watermarks-and-late-data). Keep event time as a field on the same clock. Check first report time, exact totals at cutoff and memory. Also works for delayed meter readings. |

## One tool for the whole floor

Let players pause on a particular customer ticket and choose **Lose this reply**. Run the same workload with a one-shot fault on that return trip. Then try **Lose this request** on the outbound trip. Rae sees the same unanswered request in both runs. Only one run should have a committed edit. Follow with a retry and a genuinely separate repeat order. Count the durable effects and the replies independently.

In practice mode, record the chosen fault as data for the shared transport and remeasure from the same seed. The player can compare two runs. Graded Campaign demand stays fixed. Any service with a request and reply can use this experiment.

## First playtest

Start with the two-terminal race. Have the player predict the pipe color after both receipts, then open the saved plan. Give them a chance to change where the check happens. Ask why the valve still needs attention. If they can explain that a safe rejection leaves real work unfinished, the next puzzle has earned its place.

The engine owns state transitions, scheduling, counts and costs. The application binds the player’s fields, comparisons and ports to those shared operations. Scenarios supply the records, edits, faults and promises. A result path may carry an observed miss, a refusal or a timeout. It can never carry advance knowledge of what the customer should have received.
