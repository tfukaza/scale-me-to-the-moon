# The fifth disk

**Junior Campaign** · Can a crew still get the latest rocket blueprint while you move it?

## Which stamps move?

Orbit Archive's four disks hold 800 blueprints. A stamp gives each blueprint a fixed position around the deck. Follow the rail clockwise. The first marker you reach names the disk that holds the blueprint.

The new disk sits beside the four old drives. The rail around Node.js decides which disk receives each request. Drag a marker along its side of the rail, tap the disk label to cycle through its stops or use the left and right arrows on the label. The orange stretch gives a share to disk 5. Compare the count left on each original disk with the number of rows it would transfer.

Disk 5 needs at least 120 blueprints to ease the load. More than 240 moves would fill the transfer window. The first two shifts are dry runs. Dragging previews the distribution. Release to try the route.

Open **Orders ↓**, choose an original disk and follow a stamp. Find it on the rail and follow the ticket from the fiber entrance through Node.js to storage. The reply carries the recorded rocket parts. Move a marker while the receipt is selected. Which disk answers now?

## Busy neighbors

A range full of stamps can be short. Compare what happens when the same length comes from two different neighbors. Give the new disk enough work without emptying an old one. Keep the largest and smallest inventories within 80 blueprints and the transfer within budget.

## Moving day

At one second, copy the rows on your plan. Someone revises a moving blueprint every second. Follow its revision on both disks. The snapshot contains the version from the start of the copy. A crew that reads only that snapshot may get yesterday's parts.

Watch the four drives on the old vault and the single drive on the new one. A mint head reads and a coral head writes. A striped amber flag rises when more work is waiting. Under **Orders ↓**, step through changes to the disk 5 queue. **Shelves ↑** centers both versions at the same instant.

Set the snapshot rate at the old vault. Use **Last row** to jump to the final snapshot arrival. Set **Replay** on the new disk to copy the edits. Replay can start only after the snapshot arrives. Further edits go to both disks while traffic still uses the old map. **Check** the copies after the backlog drains. **Switch** at Node.js changes the read route even if the new disk is behind. Each command runs once.

Tap a command time to see how many rows had arrived. At the end, the first failed command in **Orders ↓** takes you back to that decision. The two shelf buttons find the next edit on the old disk or the next arrival on the new one. An amber version means the new shelf is behind. Select **Copy** in the order strip to follow a transfer.

The shelves can catch up after a pilot received an old version. Watch the pilot’s trip again, step forward to another edit and compare the receipt with the current shelf. While a read is pinned, changing the copy rate or the markers keeps the same instant. If a different blueprint is now being requested, the game tells you there is no matching read. Open **Customers** to check the pilot’s expectation.

Return current blueprints and serve 95% within 200 ms. The new map must be verified and serving by 22 seconds.

## An early launch

Launch moves forward. Crews already request 18 blueprints every 100 ms. At nine seconds that rises to 27. Keep the same inventory limits and switch to verified copies before the rush. Every crew needs the current revision, and at least 95% of reads must finish within 200 ms.

Follow Sol’s request from Node.js to its disk and back. The disk serves one operation at a time. During the copy, a snapshot read can make Sol wait. After the switch, every range you gave disk 5 shares one queue. Where did Sol spend the time?

A faster copy leaves more time to replay edits. A slower one leaves more openings for readers. Moving a marker changes both the amount to copy and which disk crews visit afterward. Which change would help the crew you just watched?

## Author notes

The installation reuses the shared hash ring, snapshot migration, edit replay, disk reservations and visitor schedule. The scenario supplies the stamps, map detents, promises and rush. The application maps the physical marker positions to ranges. The engine resolves the owners and records individual transfers at delivery. Counts, copy times and revisions are read from that run.

[Apache Cassandra's architecture guide](https://cassandra.apache.org/doc/stable/cassandra/architecture/dynamo.html) discusses partition tokens and virtual nodes. [PostgreSQL logical replication](https://www.postgresql.org/docs/current/logical-replication.html) describes an initial snapshot followed by changes. This puzzle simplifies those ideas to one owner per stamp, a short set of marker positions and one-shot operator commands. The disk rates and service deadlines belong to Orbit Archive.

## Playtest evidence

The old strategy menu changed which four-disk map the game started with. The revised deck keeps the original inventories at 174, 226, 196 and 204. Of 256 marker arrangements, 127 met the transfer window and 25 also balanced all five disks. Four half ranges moved 421 blueprints. Keeping just the first two moved 210, with a gap of 125. Four one-fifth ranges moved 188, with a gap of 53. Extending the first of those to 30% pushed the gap to 87.

At 50% on disk 1, k9 moved to disk 5. At 20%, it stayed on disk 1. Its address and 820–848 ms read window stayed fixed. The same cut on every range sent 39, 60, 37 and 52 rows to the new disk. All 256 variations replayed the same twelve example keys.

At three rows per 100 ms, Replay at 3 s found 60 of 188 rows. Check at 7 s saw 180. The last snapshot landed at 7,242 ms. Neither command ran again. The 8 s switch sent Rae to disk 5 for k6. She got v2 in 30 ms and needed v9. At close, v31 was already on the new shelf. Watch Rae returned to the actual 8,030 ms receipt. Replay at 9 s brought v10 to disk 5 at 9,032 ms. Checking at 10 s and switching at 11 s worked for the first rush.

The 11 s switch missed the earlier rush by two seconds. Demand changed from 6 then 19 reads per 100 ms to 18 then 27. With seed 7143, four 20% markers, 12 rows per 100 ms and commands at 3, 7 and 8 seconds, the switch was safe but only 91.73% of 7,290 reads met the deadline. At 12,500 ms Sol asked for k6 and received the correct v14 in 206 ms. Of those, 176 ms were spent waiting on disk 5. Turning off the disk 1 marker alone reduced that wait to 66 ms. The four cable crossings still took 16 ms and service took 14 ms. Timely reads rose to 98.12%.

Leaving disk 4’s marker off instead moved 136 rows. With commands at 6, 7 and 8 seconds, a fast copy gave Sol the correct km v3 in 226 ms at the 1,500 ms visit. Dropping from 12 to 3 rows per 100 ms reduced the wait on disk 2 from 196 to 6 ms. The snapshot still finished by 5,532 ms. Timely reads rose from 94.80% to 96.50%. Across the 25 balanced maps at these command times, nine passed at the higher rate and six at the lower rate.

Seeds 17 and 7143 produced repeatable work. Renaming, reordering and changing grade thresholds preserved the journal. A separate 120-book catalog on three disks moved 22 rows and replayed one edit. Reducing its inclusive deadline from 30 to 29 ms took timely answers from 71.875% to zero with identical traffic. An early switch lost one edit.

[Earlier four-goal recording](../recordings/fifth-disk.mp4) · [Drive and pallet review](../art-service-review.md#the-fifth-disk)

The recording predates the shared platform and the higher traffic in the final shift. Use the [playable scenario](http://localhost:5173/campaign?chapter=fifth-disk&goal=1) for the current controls and measurements.
