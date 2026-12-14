# 02 · Parts counter

Twelve crews want twelve different kits from the same disk. One lookup is fast. Which order first misses the 90 ms cutoff? Try changing the number of query lanes.

Now twenty crews arrive at once. Only ten database connections may be open. A PgBouncer slot lets one query through. The next pallet waits at the app when every slot is taken. Compare the last kit with the pool open and with a cap. A tiny pool can leave disk lanes idle too.

## Study notes

Retain PacketLine reservations, 185 ms for the rush and the real peak connection count. Clone distinct stamped contents even when shapes repeat. Pool limits in the study model one user and database. See [PgBouncer](https://www.pgbouncer.org/config.html#default_pool_size).
