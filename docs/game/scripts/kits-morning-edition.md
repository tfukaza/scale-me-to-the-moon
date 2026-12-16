# 06 · Two shelves

One loading dock needs to save a new kit while six visitors browse samples. Either revision is fine for visitors. The writer alone builds up a queue. A replica can serve visitors once it has its own stock and a read route.

Rae checks her own edit next. She brings her save receipt with an empty tray. By default it follows the visitors. The replica can still have fins when the new nozzle is already on the primary. Which empty trays should use each shelf? Compare the receipt with Rae's delivery. Now step forward to the last visitor. Which part changed while everyone was waiting?

## Study notes

The profile keeps the same visitor starts at 5, 37, 69, 133, 165 and 229 ms. The second goal adds Rae at 101 ms. The application routes by the receipt on an empty tray, either inheriting the ordinary read path or overriding it. Only the writer receives full pallets. After the commit at 45 ms the copy waits 180 ms, crosses the fiber in 4 ms and uses a replica drive for 3 ms. Reads on either shelf have a free slot for Rae so that the timing is identical. The final visitor leaves the dock when replay starts at 229 ms. The edit commits at 232 ms and the visitor reaches storage at 242 ms. The separate freshness check selects Rae's actual return for comparison. See [PostgreSQL hot standby](https://www.postgresql.org/docs/current/hot-standby.html).
