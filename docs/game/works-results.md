# Measured results for all 88 goals

[Play Pallet Works](http://127.0.0.1:5197/preview/pallet-works) · [Study and limitations](works.md) · [Compare with the original versions](construction-coverage.md)

Each line compares the starter to **one** successful build on the same workload. Bold measurements show where the starter broke a promise. A change in a second measurement can explain what it cost to fix the first one. The numbers come from the simulation. They measure fictional workloads, not real service performance or player learning. Each link opens a fresh practice board.

The [browser check](../../tools/art/lunar/verify-works.mjs) opened every goal and applied the example parts through the machine controls at both screen sizes. The table uses its desktop measurements at seed 7143. Smaller numbers are desirable for ceilings (≤), larger numbers for minimums (≥). Values are rounded to two decimal places after grading.

## New Grad

| Goal | Starter → example · target |
|---|---|
| [The return trip](http://127.0.0.1:5197/preview/pallet-works?chapter=first-server&goal=1)<br>`first-server/1` | **Correct in time 0 → 3 · ≥ 3**<br>**Fresh author checks 0 → 1 · ≥ 1** |
| [Opening hour](http://127.0.0.1:5197/preview/pallet-works?chapter=catalog&goal=1)<br>`catalog/1` | **Correct in time 3 → 12 · ≥ 12** |
| [Every shopper at once](http://127.0.0.1:5197/preview/pallet-works?chapter=catalog&goal=2)<br>`catalog/2` | Correct in time 20 → 20 · ≥ 20<br>**Peak connections 20 → 4 · ≤ 10** |
| [One quiet inn](http://127.0.0.1:5197/preview/pallet-works?chapter=guestbook&goal=1)<br>`guestbook/1` | Correct in time 2 → 2 · ≥ 2<br>**Remote stores 1 → 0 · ≤ 0** |
| [Import the archive](http://127.0.0.1:5197/preview/pallet-works?chapter=blog-data&goal=1)<br>`blog-data/1` | Posts saved 20 → 20 · ≥ 20<br>**Slowest save 320 → 140 · ≤ 200 ms** |
| [The newsletter rush](http://127.0.0.1:5197/preview/pallet-works?chapter=blog-data&goal=2)<br>`blog-data/2` | **Correct by 200 ms 2 → 32 · ≥ 31** |
| [New products](http://127.0.0.1:5197/preview/pallet-works?chapter=product-catalog&goal=1)<br>`product-catalog/1` | **Correct by 200 ms 1 → 3 · ≥ 3** |
| [The first sale](http://127.0.0.1:5197/preview/pallet-works?chapter=product-catalog&goal=2)<br>`product-catalog/2` | **Correct by 200 ms 7 → 20 · ≥ 19** |
| [One supplier, 100 pages](http://127.0.0.1:5197/preview/pallet-works?chapter=product-catalog&goal=3)<br>`product-catalog/3` | **Name saved 303 → 3 · ≤ 200 ms**<br>Correct by 200 ms 6 → 6 · ≥ 6 |
| [Newsstand](http://127.0.0.1:5197/preview/pallet-works?chapter=morning-edition&goal=1)<br>`morning-edition/1` | **Correct in time 1 → 7 · ≥ 7** |
| [The editor checks](http://127.0.0.1:5197/preview/pallet-works?chapter=morning-edition&goal=2)<br>`morning-edition/2` | **Correct in time 4 → 8 · ≥ 8**<br>**Fresh author checks 0 → 1 · ≥ 1** |
| [Festival gates](http://127.0.0.1:5197/preview/pallet-works?chapter=edge-cdn&goal=1)<br>`edge-cdn/1` | Correct in time 6 → 6 · ≥ 6<br>**Origin reads 6 → 1 · ≤ 1** |
| [Stage change](http://127.0.0.1:5197/preview/pallet-works?chapter=edge-cdn&goal=2)<br>`edge-cdn/2` | **Correct in time 3 → 5 · ≥ 5**<br>Origin reads 1 → 2 · ≤ 2 |
| [Saved posters](http://127.0.0.1:5197/preview/pallet-works?chapter=edge-cdn&goal=3)<br>`edge-cdn/3` | **Correct in time 2 → 4 · ≥ 4**<br>**Saved links correct 1 → 3 · ≥ 3** |
| [The ticket printer](http://127.0.0.1:5197/preview/pallet-works?chapter=short-links&goal=1)<br>`short-links/1` | Working codes 3 → 3 · ≥ 3<br>Listed by end 3 → 3 · ≥ 3<br>**Slowest save 80 → 35 · ≤ 60 ms** |
| [Check before printing](http://127.0.0.1:5197/preview/pallet-works?chapter=short-links&goal=2)<br>`short-links/2` | Working codes 3 → 3 · ≥ 3<br>**Listed at save 0 → 3 · ≥ 3**<br>Slowest save 35 → 80 · ≤ 100 ms |
| [A festival shortlist](http://127.0.0.1:5197/preview/pallet-works?chapter=unexpected-query&goal=1)<br>`unexpected-query/1` | **Correct by 200 ms 0 → 1 · ≥ 1**<br>Indexes kept 2 → 2 · ≤ 2 |
| [The daily filter](http://127.0.0.1:5197/preview/pallet-works?chapter=unexpected-query&goal=2)<br>`unexpected-query/2` | **Correct by 200 ms 3 → 8 · ≥ 8**<br>Indexes kept 2 → 3 · ≤ 3 |
| [Parallel studios](http://127.0.0.1:5197/preview/pallet-works?chapter=sharding&goal=1)<br>`sharding/1` | **Correct in time 2 → 12 · ≥ 12** |
| [The morning truck](http://127.0.0.1:5197/preview/pallet-works?chapter=dispatch&goal=1)<br>`dispatch/1` | **Urgent in 2 s 0 → 7 · ≥ 7**<br>Routine in 6 s 8 → 5 · ≥ 5<br>Lease 10 → 10 · ≤ 10 $/hr |
| [The last backpack](http://127.0.0.1:5197/preview/pallet-works?chapter=fulfillment&goal=1)<br>`fulfillment/1` | **Shipped by 8 s 0 → 3 · ≥ 3**<br>**Sent early 3 → 0 · ≤ 0**<br>**Empty boxes 1 → 0 · ≤ 0** |
| [A call from Lina](http://127.0.0.1:5197/preview/pallet-works?chapter=fulfillment&goal=2)<br>`fulfillment/2` | **Fresh by 8 s 0 → 3 · ≥ 3**<br>**Old labels 3 → 0 · ≤ 0** |
| [Two confirmations](http://127.0.0.1:5197/preview/pallet-works?chapter=fulfillment&goal=3)<br>`fulfillment/3` | **Shipped by 11 s 2 → 4 · ≥ 4**<br>Missing slips 0 → 0 · ≤ 0 |
| [Quiet desks](http://127.0.0.1:5197/preview/pallet-works?chapter=reading-list&goal=1)<br>`reading-list/1` | Current in 200 ms 100 → 100 · ≥ 95 %<br>**List writes 48 → 0 · ≤ 10**<br>Pending copies 0 → 0 · ≤ 0 |
| [Morning rush](http://127.0.0.1:5197/preview/pallet-works?chapter=reading-list&goal=2)<br>`reading-list/2` | **Current in 200 ms 25 → 100 · ≥ 95 %**<br>Slowest copy 0 → 330 · ≤ 500 ms<br>Pending copies 0 → 0 · ≤ 0 |
| [Before launch](http://127.0.0.1:5197/preview/pallet-works?chapter=public-market&goal=1)<br>`public-market/1` | **Correct responses 1 → 3 · ≥ 3**<br>**Leaks 2 → 0 · ≤ 0** |
| [The mug changes hands](http://127.0.0.1:5197/preview/pallet-works?chapter=public-market&goal=2)<br>`public-market/2` | **Correct responses 4 → 6 · ≥ 6**<br>**Leaks or bad edits 2 → 0 · ≤ 0** |
| [The front page](http://127.0.0.1:5197/preview/pallet-works?chapter=blog&goal=1)<br>`blog/1` | **Correct in time 3 → 21 · ≥ 21**<br>**Origin reads 20 → 2 · ≤ 4** |
| [Two shelf slots](http://127.0.0.1:5197/preview/pallet-works?chapter=blog&goal=2)<br>`blog/2` | Correct in time 5 → 5 · ≥ 5<br>**Shelf hits 1 → 2 · ≥ 2** |
| [The byline correction](http://127.0.0.1:5197/preview/pallet-works?chapter=byline&goal=1)<br>`byline/1` | **Name saved 222 → 3 · ≤ 200 ms**<br>**Correct by 200 ms 3 → 10 · ≥ 10** |
| [Midnight at the pier](http://127.0.0.1:5197/preview/pallet-works?chapter=night&goal=1)<br>`night/1` | **Correct routes 4 → 8 · ≥ 8** |
| [The overnight report](http://127.0.0.1:5197/preview/pallet-works?chapter=night&goal=2)<br>`night/2` | Correct routes 8 → 8 · ≥ 8<br>**Right permissions 6 → 11 · ≥ 11** |
| [The morning newsletter](http://127.0.0.1:5197/preview/pallet-works?chapter=night&goal=3)<br>`night/3` | Correct routes 8 → 8 · ≥ 8<br>Right permissions 11 → 11 · ≥ 11<br>Timely redirects 100 → 40 · ≥ 30<br>**Timely articles 0 → 20 · ≥ 18** |
| [Six seconds to curtain](http://127.0.0.1:5197/preview/pallet-works?chapter=premiere&goal=1)<br>`premiere/1` | **Previews by 6 s 2 → 8 · ≥ 8**<br>HD by 40 s 8 → 8 · ≥ 8<br>Lease 8 → 16 · ≤ 24 $/hr |
| [The uplink goes dark](http://127.0.0.1:5197/preview/pallet-works?chapter=premiere&goal=2)<br>`premiere/2` | Encoded by 6 s 2 → 2 · ≥ 2<br>**On S3 by 6 s 0 → 2 · ≥ 2**<br>Lease 16 → 16 · ≤ 24 $/hr |
| [Last seat](http://127.0.0.1:5197/preview/pallet-works?chapter=seats&goal=1)<br>`seats/1` | **Wrong receipts 4 → 0 · ≤ 0**<br>**Wrong records 1 → 0 · ≤ 0** |

## Junior

| Goal | Starter → example · target |
|---|---|
| [One outage at a time](http://127.0.0.1:5197/preview/pallet-works?chapter=app-outages&goal=1)<br>`app-outages/1` | **Worst wave on time 0 → 5 · ≥ 5** |
| [Opening rush](http://127.0.0.1:5197/preview/pallet-works?chapter=app-outages&goal=2)<br>`app-outages/2` | **Worst wave on time 2 → 12 · ≥ 12** |
| [Two confirmed edits](http://127.0.0.1:5197/preview/pallet-works?chapter=breaking-news&goal=1)<br>`breaking-news/1` | **Confirmed after remote apply 0 → 2 · ≥ 2**<br>Writes confirmed 2 → 2 · ≥ 2 |
| [Cut fiber](http://127.0.0.1:5197/preview/pallet-works?chapter=breaking-news&goal=2)<br>`breaking-news/2` | Confirmed after remote apply 2 → 2 · ≥ 2<br>**Rejected before commit 0 → 1 · ≥ 1**<br>**Commit timeouts 1 → 0 · ≤ 0** |
| [Lease handoff](http://127.0.0.1:5197/preview/pallet-works?chapter=breaking-news&goal=3)<br>`breaking-news/3` | **Correct in time 1 → 3 · ≥ 3**<br>Confirmed after remote apply 1 → 1 · ≥ 1<br>Rejected before commit 1 → 1 · ≥ 1<br>Overlapping leases 0 → 0 · ≤ 0<br>Confirmed edits lost 0 → 0 · ≤ 0 |
| [Camera uplink](http://127.0.0.1:5197/preview/pallet-works?chapter=request-path&goal=1)<br>`request-path/1` | **Correct in time 1 → 10 · ≥ 10** |
| [The burst](http://127.0.0.1:5197/preview/pallet-works?chapter=request-path&goal=2)<br>`request-path/2` | **Correct in time 4 → 8 · ≥ 8**<br>**Intake drops 4 → 0 · ≤ 0** |
| [Grant renewal](http://127.0.0.1:5197/preview/pallet-works?chapter=request-path&goal=3)<br>`request-path/3` | Correct in time 8 → 8 · ≥ 8<br>**Lease credits 25 → 11 · ≤ 12** |
| [The lighting edit](http://127.0.0.1:5197/preview/pallet-works?chapter=render-farm&goal=1)<br>`render-farm/1` | **Previews in 1.5 s 83.3 → 100 · ≥ 95 %**<br>Finals by 20 s 4 → 4 · ≥ 4<br>Lease 29 → 29 · ≤ 35 $/hr |
| [The whole team checks](http://127.0.0.1:5197/preview/pallet-works?chapter=render-farm&goal=2)<br>`render-farm/2` | **Previews in 1.5 s 50 → 100 · ≥ 95 %**<br>Finals by 20 s 4 → 4 · ≥ 4<br>Lease 29 → 29 · ≤ 35 $/hr |
| [An early review](http://127.0.0.1:5197/preview/pallet-works?chapter=render-farm&goal=3)<br>`render-farm/3` | **Previews in 1.5 s 61.1 → 100 · ≥ 95 %**<br>Finals by 20 s 4 → 4 · ≥ 4<br>Lease 29 → 35 · ≤ 35 $/hr |
| [Did my entry arrive?](http://127.0.0.1:5197/preview/pallet-works?chapter=upload-intake&goal=1)<br>`upload-intake/1` | **Valid IDs in 500 ms 0 → 4 · ≥ 4**<br>Ready by 4.5 s 4 → 4 · ≥ 4 |
| [Four judges](http://127.0.0.1:5197/preview/pallet-works?chapter=upload-intake&goal=2)<br>`upload-intake/2` | **Valid IDs in 500 ms 4 → 8 · ≥ 8**<br>**Ready by 8 s 7 → 8 · ≥ 8**<br>**Seen in 600 ms 0 → 8 · ≥ 8** |
| [An interrupted video](http://127.0.0.1:5197/preview/pallet-works?chapter=upload-intake&goal=3)<br>`upload-intake/3` | Valid IDs in 500 ms 3 → 3 · ≥ 3<br>Ready by 6 s 3 → 3 · ≥ 3<br>Seen in 600 ms 3 → 3 · ≥ 3<br>**Peak RAM 34 → 8 · ≤ 8 MiB**<br>Orphans 0 → 0 · ≤ 0 MiB<br>Partial jobs 0 → 0 · ≤ 0 |
| [Missing receipt](http://127.0.0.1:5197/preview/pallet-works?chapter=receipts&goal=1)<br>`receipts/1` | **Settled once 5 → 6 · ≥ 6**<br>Extra credits 0 → 0 · ≤ 0<br>Invalid credits 0 → 0 · ≤ 0<br>**Bad jobs isolated 0 → 1 · ≥ 1**<br>**Lost or misfiled 2 → 0 · ≤ 0** |
| [Shard outage](http://127.0.0.1:5197/preview/pallet-works?chapter=receipts&goal=2)<br>`receipts/2` | **Settled once 5 → 6 · ≥ 6**<br>Extra credits 0 → 0 · ≤ 0<br>Invalid credits 0 → 0 · ≤ 0<br>Bad jobs isolated 1 → 1 · ≥ 1<br>**Lost or misfiled 1 → 0 · ≤ 0** |
| [A ride from the station](http://127.0.0.1:5197/preview/pallet-works?chapter=indexes&goal=1)<br>`indexes/1` | **Indexed version 1 → 2 · ≥ 2** |
| [Two visits to one page](http://127.0.0.1:5197/preview/pallet-works?chapter=indexes&goal=2)<br>`indexes/2` | **Indexed version 0 → 1 · ≥ 1**<br>Index writes 0 → 1 · ≤ 1 |
| [Going once](http://127.0.0.1:5197/preview/pallet-works?chapter=auction-night&goal=1)<br>`auction-night/1` | Wrong receipts 0 → 0 · ≤ 0<br>Wrong records 0 → 0 · ≤ 0<br>Right by 200 ms 28 → 28 · ≥ 27<br>**Storage checks 28 → 19 · ≤ 23** |
| [Twenty milliseconds left](http://127.0.0.1:5197/preview/pallet-works?chapter=auction-night&goal=2)<br>`auction-night/2` | **Wrong receipts 1 → 0 · ≤ 0**<br>**Wrong records 1 → 0 · ≤ 0**<br>Right by 200 ms 28 → 29 · ≥ 28<br>Bid checks 20 → 20 · ≤ 24<br>Current prices 120 → 120 · ≥ 120<br>**Price reads at DB 120 → 6 · ≤ 6** |
| [Full catalog](http://127.0.0.1:5197/preview/pallet-works?chapter=midnight-drop&goal=1)<br>`midnight-drop/1` | **Correct in time 5 → 20 · ≥ 20**<br>**Peak connections 20 → 4 · ≤ 10** |
| [Doorbusters](http://127.0.0.1:5197/preview/pallet-works?chapter=midnight-drop&goal=2)<br>`midnight-drop/2` | Correct in time 21 → 21 · ≥ 21<br>**Origin reads 20 → 2 · ≤ 3**<br>Wrong replies 0 → 0 · ≤ 0 |
| [Was that my login?](http://127.0.0.1:5197/preview/pallet-works?chapter=history-store&goal=1)<br>`history-store/1` | **Correct by 200 ms 0 → 1 · ≥ 1** |
| [A frequent traveler](http://127.0.0.1:5197/preview/pallet-works?chapter=history-store&goal=2)<br>`history-store/2` | **Correct by 200 ms 1 → 5 · ≥ 5** |
| [Across the month boundary](http://127.0.0.1:5197/preview/pallet-works?chapter=history-store&goal=3)<br>`history-store/3` | Correct by 200 ms 5 → 5 · ≥ 5<br>**Largest group 365 → 30 · ≤ 30** |
| [Jo’s contacts](http://127.0.0.1:5197/preview/pallet-works?chapter=people&goal=1)<br>`people/1` | **Correct by 200 ms 0 → 1 · ≥ 1** |
| [Two paths to Rae](http://127.0.0.1:5197/preview/pallet-works?chapter=people&goal=2)<br>`people/2` | **Correct by 200 ms 0 → 5 · ≥ 5** |
| [The popular friend](http://127.0.0.1:5197/preview/pallet-works?chapter=people&goal=3)<br>`people/3` | **Correct by 200 ms 0 → 3 · ≥ 3** |
| [One new disk](http://127.0.0.1:5197/preview/pallet-works?chapter=hash-ring&goal=1)<br>`hash-ring/1` | **Keys moved 645 → 89 · ≤ 240** |
| [Busy neighbors](http://127.0.0.1:5197/preview/pallet-works?chapter=hash-ring&goal=2)<br>`hash-ring/2` | Keys moved 89 → 188 · ≤ 240<br>**Load spread 141 → 53 · ≤ 80** |
| [Moving day](http://127.0.0.1:5197/preview/pallet-works?chapter=hash-ring&goal=3)<br>`hash-ring/3` | Keys moved 188 → 188 · ≤ 240<br>Load spread 53 → 53 · ≤ 80<br>Within 200 ms 99.96 → 100 · ≥ 95 %<br>**Verified switch by rush 0 → 1 · ≥ 1**<br>**Wrong redirects 1 → 0 · ≤ 0**<br>**Missing or stale at switch 1 → 0 · ≤ 0**<br>Lease 68 → 68 · ≤ 68 $/hr |
| [Premiere countdown](http://127.0.0.1:5197/preview/pallet-works?chapter=growing-pains&goal=1)<br>`growing-pains/1` | **Keys moved 597 → 216 · ≤ 240**<br>Load spread 2 → 28 · ≤ 80<br>**Within 200 ms 80.57 → 99.85 · ≥ 95 %**<br>**Verified switch by rush 0 → 1 · ≥ 1**<br>**Wrong redirects 1 → 0 · ≤ 0**<br>**Missing or stale at switch 1 → 0 · ≤ 0**<br>Lease 56 → 56 · ≤ 56 $/hr |
| [One busy publisher](http://127.0.0.1:5197/preview/pallet-works?chapter=viral-link&goal=1)<br>`viral-link/1` | **Correct in time 2 → 8 · ≥ 8** |
| [One busy code](http://127.0.0.1:5197/preview/pallet-works?chapter=viral-link&goal=2)<br>`viral-link/2` | **Correct in time 7 → 28 · ≥ 28**<br>**Origin reads 20 → 2 · ≤ 3**<br>Lease credits 12 → 14 · ≤ 14 |
| [A marketplace under load](http://127.0.0.1:5197/preview/pallet-works?chapter=marketplace&goal=1)<br>`marketplace/1` | **Correct by 200 ms 3 → 80 · ≥ 76**<br>**Partial orders 1 → 0 · ≤ 0**<br>Storage 12 → 32 · ≤ 34 $/hr |
| [A guest from orbit](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=1)<br>`celebrity/1` | **Current in 200 ms 0 → 100 · ≥ 95 %**<br>**List writes 289 → 0 · ≤ 10**<br>**Pending copies 239 → 0 · ≤ 0** |
| [Landing day](http://127.0.0.1:5197/preview/pallet-works?chapter=celebrity&goal=2)<br>`celebrity/2` | **Current in 200 ms 25 → 100 · ≥ 95 %**<br>List writes 0 → 32 · ≤ 40<br>Slowest copy 0 → 330 · ≤ 500 ms<br>Pending copies 0 → 0 · ≤ 0 |
| [Weekday schedule](http://127.0.0.1:5197/preview/pallet-works?chapter=on-call&goal=1)<br>`on-call/1` | **Correct in time 3 → 10 · ≥ 10**<br>Lease credits 5 → 7 · ≤ 8 |
| [Saturday schedule](http://127.0.0.1:5197/preview/pallet-works?chapter=on-call&goal=2)<br>`on-call/2` | **Correct in time 3 → 10 · ≥ 10**<br>Lease credits 7 → 8 · ≤ 8 |
| [The trailer](http://127.0.0.1:5197/preview/pallet-works?chapter=shared-machine&goal=1)<br>`shared-machine/1` | **First file 11004 → 6004 · ≤ 6100 ms**<br>Cost 6.2 → 6.2 · ≤ 6.3 cr |
| [The contact sheet](http://127.0.0.1:5197/preview/pallet-works?chapter=shared-machine&goal=2)<br>`shared-machine/2` | **Files finished 3 → 10 · ≥ 10**<br>Cost 6.2 → 6.2 · ≤ 6.3 cr |
| [A machine goes dark](http://127.0.0.1:5197/preview/pallet-works?chapter=keep-three&goal=1)<br>`keep-three/1` | **Within 200 ms 48.46 → 96.92 · ≥ 95 %**<br>Cost 2.64 → 2.64 · ≤ 3 cr |
| [Shared power](http://127.0.0.1:5197/preview/pallet-works?chapter=keep-three&goal=2)<br>`keep-three/2` | **Within 200 ms 30.67 → 97.16 · ≥ 95 %**<br>Cost 2.64 → 2.64 · ≤ 3 cr |
| [Find seat 17](http://127.0.0.1:5197/preview/pallet-works?chapter=recover-data&goal=1)<br>`recover-data/1` | **Rows recovered 1 → 2 · ≥ 2**<br>Cost 1.24 → 1.48 · ≤ 2 cr |
| [Repair the writer](http://127.0.0.1:5197/preview/pallet-works?chapter=recover-data&goal=2)<br>`recover-data/2` | **Rows recovered 0 → 1 · ≥ 1**<br>Cost 2.72 → 2.72 · ≤ 3 cr |
| [Doors at eight](http://127.0.0.1:5197/preview/pallet-works?chapter=opening-night&goal=1)<br>`opening-night/1` | **Within 200 ms 36.95 → 99.9 · ≥ 99 %**<br>Cost 0.7 → 3.58 · ≤ 3.7 cr |
| [The encore](http://127.0.0.1:5197/preview/pallet-works?chapter=opening-night&goal=2)<br>`opening-night/2` | **Within 200 ms 30.64 → 78.54 · ≥ 76 %**<br>Cost 0.76 → 5.56 · ≤ 6 cr |
| [Doors on day four](http://127.0.0.1:5197/preview/pallet-works?chapter=room-to-grow&goal=1)<br>`room-to-grow/1` | **Served 94.7 → 100 · ≥ 99 %**<br>Longest shortage 7 → 0 · ≤ 12 h<br>Total bill 212 → 221.33 · ≤ 260 cr |
| [Lunch twice](http://127.0.0.1:5197/preview/pallet-works?chapter=second-rush&goal=1)<br>`second-rush/1` | **Served 97.01 → 99.25 · ≥ 98 %**<br>**Published 97.01 → 99.25 · ≥ 98 %**<br>Longest shortage 7 → 1 · ≤ 12 h<br>Total bill 514.36 → 529.36 · ≤ 560 cr |
| [Five days of trailers](http://127.0.0.1:5197/preview/pallet-works?chapter=buy-or-rent&goal=1)<br>`buy-or-rent/1` | Served 98.54 → 98.54 · ≥ 98 %<br>Longest shortage 7 → 7 · ≤ 12 h<br>**Total bill 676 → 644 · ≤ 670 cr** |
| [A season of episodes](http://127.0.0.1:5197/preview/pallet-works?chapter=buy-or-rent&goal=2)<br>`buy-or-rent/2` | Served 99.84 → 99.84 · ≥ 99 %<br>Longest shortage 7 → 7 · ≤ 12 h<br>**Total bill 2880 → 1800 · ≤ 2400 cr** |
| [Three paydays](http://127.0.0.1:5197/preview/pallet-works?chapter=hosting-bill&goal=1)<br>`hosting-bill/1` | Served 99.02 → 98.76 · ≥ 98 %<br>**Published 92.07 → 98.76 · ≥ 98 %**<br>Longest shortage 7 → 7 · ≤ 12 h<br>**Total bill 2884.42 → 1994.42 · ≤ 2000 cr** |
