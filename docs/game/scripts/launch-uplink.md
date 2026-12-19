# The launch uplink

[Play the campaign](http://localhost:5173/campaign?chapter=launch-uplink)

**Where can a kit wait, and when does waiting cost a crew its launch?** You run Northstar’s launch dock. A crew sends a loaded pallet to replace a kit. Node.js calls PostgreSQL to save it. The crew needs the receipt before it can install the parts.

[Earlier recording with separate floor and roof views](../recordings/uplink-crews.mp4)

Each end of the cable has two controls. **Adapter** and **Send buffer** change how quickly kits leave the dock and how many can wait there. **CPUs** and **Rack** control how much work Node.js can take in. Tap a machine’s name to inspect its equipment. Use the arrow keys on a focused control to change one setting at a time.

Pick a crew ticket to follow one request through the installed program. **Watch** runs it again. The arrows step through measured events and **Outcome** jumps to its result. Keep that ticket selected while changing a setting or using **Undo**. **Finish** measures the whole shift and can name another crew to investigate. A cross means missing or incorrect work. An exclamation mark means a correct delivery arrived late.

## One kit every 12 ms

Ten crews send their replacements 12 ms apart. Each needs a receipt within 85 ms of sending its kit. Pick one missed delivery and find the last place it reached.

Try **Finish → Watch dock**. Crew 4 tries to send a kit at 36 ms. Increase the send buffer to four places and step forward through that same save. The adapter starts at 72 ms, finishes sending at 96 ms and the pallet reaches Node.js at 100 ms. Moving the machines closer keeps the 4 ms crossing. Which wait can a faster adapter shorten?

The dock adapter sends one kit at a time. Its send buffer holds the kit on the adapter and any waiting behind it. If every place is taken, the next kit stays behind. Try a faster adapter. Where is the first gap in the line now?

On the far side of the cable, Node.js has its own limit. Each CPU adds an intake place and can work on one instruction at a time. The waiting rack adds places without doing work. A queue buys time for a short burst. What happens if the next crew always arrives sooner than the service can clear a place?

## Eight together

The launch bell rings and eight loaded pallets arrive at once. Each crew now allows 130 ms. Before adding capacity, predict how many kits can leave a two-place buffer. A faster adapter finishes earlier, but the dock still has to admit the whole group at the bell.

Compare a waiting rack with more CPUs on the receiving side. Select the last kit, then step from the dock to the intake and the Call on Node.js. Does the app need more room, more time to process a kit or both?

## A smaller grant

The same eight crews have negotiated a 150 ms deadline. They can spend only 23 credits. PostgreSQL costs 3 credits, a CPU costs 2, and each buffer or rack space costs 1. The 24, 12 and 6 ms adapters cost 2, 4 and 8 respectively.

Keep the burst intact. Which piece of equipment can you afford to slow down? Check whether the last receipt still arrives in time. If a single worker falls behind, look at whether extra places shorten that wait.

## Before and after

Four crews need proof of what changed. At the bell each crew requests a copy of its old kit, then sends its replacement. At 48 ms each crew asks for the new kit. Eight copies and four receipts must each arrive within 110 ms of the request. The grant rises to 27 credits.

Trace crew 2’s empty pickup ticket and loaded save. Even with several CPUs, a Call has only one outbound lift. A pallet can finish its CPU work and still wait on the belt for that lift. A Filter can send loaded trays and empty tickets in different directions. Watch the next contact as well. If two routes meet again at Reply, which returned pallet waits?

When the last copy arrives, check its edition. More room at the dock can prevent a loss without making the service fast enough. A second route on the same desk can unlock work while both paths continue to use the same database.

Use two send places, the 24 ms adapter, two CPUs and two rack places. Pick **Crew 2 · Get +48**. The copy arrives in 88.33 ms, yet the customer is disappointed. Open **Customers** to check what they expected. Use **Trace refused save** to find the missing replacement and **Back to pickup** to return to the exact receipt.

There’s another way to get the wrong answer. If a save passes the original pickup on a faster branch, the crew can get the new kit too early. **Trace earlier commit** takes you to the write that supplied that version. Compare the commit with the instant the read started. Two events can share a timestamp and still happen in a definite order.

## Author notes

The decisions are where to pay for waiting space, how fast to feed the app and which requests to put on the same physical route. The scenario reuses the sender, intake rack, CPU slots, database, customer visits and receipt checks from the kit application. The shared grid owns inlet locks, CPU occupancy, asynchronous Calls and return contacts. The profile supplies the four existing workloads, one permanent installation and new limits. No special queueing rule or completion shortcut applies to a goal.

The [interview exercise on backpressure](https://sysround.com/concepts/backpressure) motivates distinguishing a burst from a sustained mismatch. [Google’s SRE chapter on queue management](https://sre.google/sre-book/addressing-cascading-failures/) describes queue limits and latency under load. This game models finite admission and immediate rejection. Crews send on a fixed schedule without retries or feedback to slow the producer.

All four measurements use one PostgreSQL lane with 5 ms service, 4 ms hops, the same roof speed of 1.5 and seed 7143. The game charges for equipment even when idle. The deadline applies from each crew’s dispatch. The sender frees a place when serialization finishes. Arrivals at the same instant can reuse it. The final wave at 48 ms tests that boundary.

The four hardware pins are adapter, CPU count, waiting rack and send buffer. The three choices on each pin are 24/12/6 ms, 1/2/4 CPUs, 0/2/6 rack places and 2/4/8 buffer places. The 6 × 6 program starts with one Intake, a Call to PostgreSQL and two Replies. Use the same installed equipment and routes across all four goals.

| Goal | Measured comparison | Example result |
| --- | --- | --- |
| One kit every 12 ms | With `0000` four kits never leave the dock. With `1000` none are lost there, but Node.js refuses three. | `1100` delivers ten in time. |
| Eight together | The previous two-place buffer loses six. With `2102` all leave the dock and two are refused at intake. | `2112` uses two CPUs and two rack places, finishing at 126 ms. `2202` uses four CPUs and no rack, finishing at 121 ms. |
| A smaller grant | Both previous designs meet the deadline but cost 25 and 27 credits. | `1112` costs 21 credits. Dropping the rack to `1102` costs 19. Both finish in 136.33 ms. |
| Before and after | With `2202` the straight line refuses two pickups and delivers eight of twelve on time. A split that lets the save overtake Crew 4’s original read gets eleven right even though the slowest trip takes only 106.33 ms. | The split below delivers twelve correct results in at most 109.33 ms at the same 27 credits. Another compact split finishes in 106 ms. |

One installation uses this grid. Read the rows in socket order. The Filter sends loaded kits up and empty tickets right. Both edge Calls use the same PostgreSQL table. The two `o` cells beside each Call belong to its return wells. Each R is a Reply.

```text
  .   .   C   o   o   .
  .   .   ↑   R   R   .
  I   →   F   →   →   C
  .   .   .   .   R   o
  .   .   .   .   R   o
  .   .   .   .   .   .
```

Move the Filter and upper branch one socket left, keeping a continuous row of belts and both edge Calls. Crew 4’s save commits just before its original read begins, both at 85.33 ms. Move the branch back and the read sees v1 at 83.33 ms, ahead of the v2 commit at 93.33 ms. Only the measured answers, timing, refusals and bill count toward the promises.
