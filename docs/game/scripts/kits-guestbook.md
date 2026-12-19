# 03 · The overnight handoff

The departing crew leaves a new kit for the morning shift. Both use one machine. Can they share it after the rented server goes back?

An embedded SQLite file lives with Node.js. PostgreSQL sits across the fiber. Keep the package on the path both shifts use, then check that the new nozzle is present. Simply returning the rented store loses the route.

## Extra shift · The second host

Run the very same two orders. Both machines start with the fins kit. The load balancer sends the evening save to Node.js and the morning tray to Node.js 2. Will the crew get fins or a nozzle? Compare the save receipt with the delivery. Both operations still have 70 ms each. The lease cap has lifted.

Try restoring the rental alone. Which file does each host actually open? Both crews need a route to the updated record. Change the storage policy at either Node.js host. The policy applies to both hosts. Each host can use its own SQLite file, or both can reach one PostgreSQL row. The receipt locates the save. Look for the same part at pickup.

## Study notes

The engine owns existing round-robin dispatch, one store and processor per local host, and shared remote storage over the same fiber. Test file isolation separately with unrelated keyed records and both directions of handoff. The application exposes the host and source on the receipt. The profile adds an optional second host and relaxes the rental constraint while retaining the same order times, parts, actions, and deadline. The base goal stays available.

Each SQLite file starts from the same snapshot. The hosts have independent disks with no copy feed or network mount. Multiple processes can use one SQLite file on a single host. Shared filesystems, writer concurrency, replication and application-mediated remote access are outside this experiment. See [SQLite deployment guidance](https://www.sqlite.org/whentouse.html).
