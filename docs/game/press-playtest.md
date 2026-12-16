# Press and repair benches

I entered through **Play campaign → Chapters → Junior** with a fresh save, without opening the explanations. I ran the starters and the changes below at 1× in desktop Chromium, 1440 × 880 at device pixel ratio 1.25. I also paused, scrubbed backward over the first repair and opened **Inside engine** to compare the two orders. This is a developer playtest. Whether a new player predicts the outcomes unaided still needs a human session.

## Finding the benches

- In **7. Index updates**, choose **Saved offset** on the Indexer and finish **A changed nozzle**. Open **Extra shift** for **Two spares**. The second goal in that lab is **Repairs first**.
- In **18. The shared machine**, raise **Units per Pod** from two to five and finish **One urgent launch**. The run drops from 8,076 to 5,477 ms against a 6,100 ms target. Open **Extra shift** for **New tanks only** and use goal 2 for **The launch window**.

The labs are easiest to find immediately after a clear. The chapter list names the base goals, so someone looking for a press puzzle by name can miss this route.

## Four experiments

Only the fields marked **Key** use references. All other fields stay on **Copy**. Times are simulated milliseconds. Spare and rocket times run from the crew order.

| Lab | Keys | Press | Observed result |
| --- | --- | --- | --- |
| Two spares | None | On order | Save 71 exceeds 30. Last rocket 208. |
| Two spares | Nozzle | On order | Pass. Save 15 leaves the crews paying for the lookup. Last rocket 296 of 300. |
| Repairs first | Engine | On order | Save 36. Spares 60 exceed 52 and the last rocket takes 264 of 256. |
| Repairs first | Engine | On save | Pass. Save 100, spares 48, last rocket 252. |
| New tanks only | Nozzle | On save | Four stale orders, even though the spares arrive in 70 and the last rocket in 178. |
| New tanks only | Engine | On order | Pass. All current, spares 64, last rocket 268. |
| The launch window | Engine | On order | All current, spares 60. The last rocket takes 264 of 204. |
| The launch window | None | On save | Pass. All current, spares 76, last rocket 184. |

## What to watch

**Repairs first.** With the press on save, watch the two 12 ms strokes begin at 168 and 180 ms. PostgreSQL starts writing at 196. The spares rise at 392 and 408 ms, each 12 ms earlier than the on-order design. The small plan above the floor now shows the number of engines to press before the save. All six rockets share those two rebuilds.

**New tanks only.** The first read begins at 164 ms. The press runs from 168 to 180 and the save queues at 184. The first spare arrives at 188. The warmup rocket used to vanish when the spare arrived. It now descends into the rear well while the spare rises in the front red clamp. Seek from 194 back to 188 to see both loads at contact. The second engine arrives at 204 with **Repair 2 · Unchanged**. Open **Inside engine** on this delivery. The tanks look alike, but their plates read v1 and v2. The small metal pips identify keys, while the plates show the actual revisions read. Both engines remain available for comparison. The write starts at 292 and commits at 327. Reopening the earlier order still shows its original parts.

With an engine key and a press on order, the write instead reaches PostgreSQL at 132 ms. The order leaves at 134. The save commits at 146, exactly when the first queued read starts. All eight orders see current parts.

**The launch window.** Preparing two engines before saving works with this longer lead. The write starts at 196 ms. Crews order at 230, but the first read waits until the commit at 266. Try adding keys for both tank and nozzle while leaving the engine copied. All eight arrive on time, yet all eight are stale. The first read started at 238 and the edit committed at 436. At Finish the front two red spare clamps remain visible beneath the six rejected rockets.

The dock still relies on the clamp and the active receipt for the verdict at normal scale. Exact component revisions are deliberately in the enlarged case. The visual changes leave service time, order deadlines and grading unchanged.
