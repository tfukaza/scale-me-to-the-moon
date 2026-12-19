# The museum’s launch tickets

[Play the campaign](http://localhost:5173/campaign?chapter=museum-tickets) · [Watch the pickup and the eviction](../recordings/museum-cache.mp4)

**What does a visitor’s ticket promise?** You run the print desk at the launch museum. Sol scans a ticket to print a kit for a model rocket. A fast printer is little comfort if it hands her the wrong parts. By the end of the tour, explain how a copy can save a trip, how to tell when it went stale and when the original must survive a change.

## One printed ticket

Six visitors scan the same ticket for kit 1 with fins. Each visitor has 75 ms. The museum can afford one read from PostgreSQL, the origin that holds the original.

Watch Sol’s ticket on the Node.js roof. The installed Call asks PostgreSQL and Reply sends the copy home. Each completed origin read leaves a mark under the ticket number. Follow the second scan. Did the desk ask the origin for the same kit again? Can a ticket have a green check and a red mark?

The cache is a shelf for two copies. Each Call has a destination. A shelf lookup takes time even when the shelf is empty. Found carries a copy. Miss sends the ticket on without one. If the desk fetches the original after a miss, the returning copy fills the shelf. Compare the first two scans and count origin reads. What route could handle both an empty shelf and a full one?

## A replacement nozzle

The first two visitors still need fins. At 155 ms Rae sends a change that replaces the fins with a nozzle. The museum promises the nozzle to the next two visitors using the very same printed address. Bo scans at 207 ms while Rae could still be waiting for her receipt. All five trips, including the save, have 75 ms each. Two origin reads are available.

Only PostgreSQL can commit a change. The cache sends a loaded save down its Miss belt unchanged. A Filter can give loaded trays and pickup tickets different routes. Purge sends a removal to the cache when PostgreSQL commits the change. It has to travel too. Compare the instant Bo checks the shelf with the instant the old copy disappears. Which trip needs to finish its work sooner?

## The museum order

Collectors now keep tickets for particular editions. Each trial begins with the original fins. Rae saves the nozzle. After the edit Sol asks for fins, Bo asks for a nozzle, then Sol asks for fins again. All four trips have 80 ms each. Keep the two-read allowance.

Inspect the address on Sol’s ticket and compare it with Rae’s. A shared address can change what a ticket means. With a separate address per edition, a ticket keeps pointing to its original kit. What would clearing the shelf accomplish if the origin had already overwritten the fins?

## One more exhibit

Rae makes the same edit. The visitors request fins, nozzle and fins again. Now Tao asks for kit 3. The shelf has two spaces. Sol wants her fins once more. Serve all six trips within 80 ms each and make at most three origin reads.

When the shelf is full, FIFO removes the first copy to arrive. LRU removes the copy used least recently. Before Tao’s kit arrives, name the oldest arrival and the last copy anyone touched. Tap ticket 4, Sol’s second visit, and watch the gold tab below the two pockets. Which address do you expect to find on the shelf when Sol returns?

## The last visitor

Replay the tour with one change. Bo is last and wants the nozzle. The same deadlines and read allowance apply. Predict the contents of the shelf before his scan. Check the last delivery and the eviction it records.

The museum can print the right editions with either replacement rule if it pays for another trip to the origin. The important distinction is which visitor needs that trip. Changing one customer’s order can change which copy is worth keeping.

## Author notes and replay evidence

Players choose the path through the desk, what an address identifies and which copies to retain. The existing kit application supplies independent expected editions, actual kit manifests and per-visitor deadlines. The profile supplies the board, visitor sequence, edit time and checks. The shared grid schedules each Call and Filter. PacketLine uses the existing disk, cache port, fills, expiry, eviction and purge. The port takes 1 ms per visit, each hop takes 4 ms, and the disk takes 32 ms without contention. Those are game assumptions. A separate book-copy workload exercised the same port, zero-valued payloads, expiry at the exact deadline, saved editions and concurrent readers on three hosts.

The [CDN interview questions](https://seeitflow.com/system-design/advanced-distributed-systems/cdn/interview-perspective) motivated changing the promise from updated content to a retained edition. [Microsoft’s cache-aside guidance](https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside) discusses invalidating a copy after updating the original and the potential for stale reads. [Amazon’s file versioning guide](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/UpdatingExistingObjects.html) explains giving updated content new names. This installation deliberately retains both named originals. The museum runs an exact two-place FIFO or LRU shelf.

Seed 7143. The three settings in order are On write, URL and Evict. The alternatives are Keep or Purge, Shared or Per edition, FIFO or LRU. Each goal begins with a fresh data set and an empty cache. Direct entry supplies an example of the preceding design. On advancement the player keeps their own installation.

| Goal | Previous design under this demand | One measured answer |
| --- | --- | --- |
| One printed ticket | The direct path serves all six in 55.25 ms each but spends six reads. | The first shelf miss costs 73 ms. The remaining five hits take 24.25 ms each. |
| A replacement nozzle | Keeping the copy gives two stale replies. Adding Purge alone lets Bo probe at 206.25 ms before removal at 217 ms. | A separate save route with Purge removes the old copy at 206.25 ms. Bo probes at 208.25 ms. All five pass with two origin reads. |
| The museum order | One shared address leaves both of Sol’s pickups with the nozzle. | Edition keys return both versions. Two origin reads supply three pickups. |
| One more exhibit | FIFO discards the fins, requiring four reads. | LRU retains the revisited fins. Three origin reads and two hits cover the pickups. |
| The last visitor | LRU now discards the nozzle. | FIFO retains the nozzle and cuts four reads to three. |

Reproduction pins for the 16 roof cells follow. A separate save route can win the opening goal immediately. Other working layouts earn the same grade.

- Direct — `0 0 0 0 0 0 0 0 2 5 1 0 0 0 0 0`
- Shelf first — `0 0 0 0 22 0 0 0 94 5 1 0 1 0 0 0`
- Separate save route — `22 0 0 0 26 5 1 0 94 5 1 0 1 0 0 0`
- Alternate layout — `0 0 0 0 0 65 1 1 2 16 88 17 0 0 0 0`
