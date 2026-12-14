# Tiny Orbit Scaling · Part 4 — The viral link

## Design challenge

Launch Desk creates most of the links. Later one link attracts the whole crowd. Compare the hottest shard with the age of its cached redirect after an edit.

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

One publisher creates thousands of links. Then everyone opens the same one. Keep redirects fast as the busiest part of the system changes.

Up to four servers can share the traffic. First a publisher dominates writes. Then a single code dominates reads. Does spreading an index solve both?

## Goal 1 · A national publisher joins

You operate Tiny Orbit, a service that turns long web addresses into short links. Launch Desk now publishes nearly nine out of ten new links. Its editors complain that their newest links arrive late.

Tiny Orbit can spread new links across up to four PostgreSQL servers. A second index lists the newest codes by creator. Every Launch Desk post updates the same creator entry, so one disk can be swamped while others sit idle. That’s a **hot partition**.

With one **bucket**, the editor looks up one list. With four, the store uses each code’s hash to pick one of four smaller lists for that creator. The editor’s page now has to merge four lists to find the newest ten.

Standard storage costs $48/hr. Expanded adds $8/hr to speed up every disk. The connected Redis costs $5/hr when used for redirects. It can spare repeated lookups.

At least 95% each of redirects, publishes and creator pages must finish correctly within 200 ms. Stay within $56/hr for storage.

Check which shard accumulated the longest queue. Does speeding up every disk make sense if only one fell behind?

Which change would help the busiest disk within your budget? Check what a creator page asks of each shard.

## Goal 2 · Everyone scans the same ticket

Launch Desk uses your URL shortener, Tiny Orbit, to share a concert stream. It puts tiny.example/k7x on screen three times during a televised concert. Thousands of fans follow the link. At 1.9 s the publisher switches its destination from the preview to the live show.

The creator index helps editors list their links. Fans supply the same short code every time, so the hash keeps sending them to the same owner. This is a **hot key**.

Keep at least 95% each of redirects, publishes and creator pages correct within 200 ms. The storage budget has fallen to $53/hr.

Launch Desk still publishes heavily. Four creator buckets spread those writes. Standard storage costs $48/hr and Expanded adds $8/hr.

Node.js can query the database directly or check Redis first for $5/hr more. Redis holds 32 destinations for up to eight seconds each.

A longer cache lifetime saves more lookups but keeps fans on the preview until the copy expires. A stale redirect misses the target.

Which work can you avoid each time another fan follows k7x? Which work must still reach the database?

## What you learned

One busy creator produced many distinct codes. Splitting that creator’s list spread the writes, though editors had to merge results.

One **hot key** always led to the same shard. A cache let many fans share a single lookup.

## Review notes

Size the shard set, split the creator index and decide what to cache. Share Redis behavior.
