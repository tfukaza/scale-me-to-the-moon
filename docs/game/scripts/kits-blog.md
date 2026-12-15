# 15 · Two spaces in Redis

The first rush wants the fins kit. The next wants its replacement. Redis can keep a clone across several lookups. Compare the shortest and longest lifetimes. One puts work back on PostgreSQL and the other can send out old stock.

Three designs now compete for two slots. Follow A, B, A, C, A. When C arrives, does opening A count as use? The last customer makes the difference visible.

## Study notes

Retain cache capacity, expiry, eviction order and work in PacketLine. The application checks each part and revision. The workload supplies the request order. The model compares exact FIFO and LRU policies on two slots.

## Extra shift · The other regular

From the second goal, carry a win forward. Only the fifth visitor changes. They now ask for kit 2. Open **Cache at read** to inspect the two live kits immediately before the lookup. The one at the front would go next. Step back to the third visit, then replay with the other eviction rule. Which visit determined the order of the shelf? If neither policy is working, check when the missing copy expired.

The cache observer records the time and cause of removal. It preserves the shelf at the instant of the probe, before a hit can change recency or a later fill can replace an entry. A separate office-directory test covers expiry exactly at a lookup, expiry between lookup and fill, and eviction of a live row.
