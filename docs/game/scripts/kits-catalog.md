# 02 · Parts counter

How can we get more kits out of the same PostgreSQL machine? The launch dock has 14 lease credits. Node.js needs eight. Each database lane costs three and can make one clone at a time.

Twelve crews order different kits, 15 ms apart. Each has 90 ms. Find the first late pallet, then try giving it another lane. Can we afford every lane? Check both deliveries and rent.

Now twenty crews arrive at once. Each gives us 350 ms. Take the launch design into this rush on the same lease. Does the last kit take longer to copy when the database is crowded?

PgBouncer lends a limited number of database connections. The next pallet waits outside until a connection comes back. Try one slot. Where does the last pallet wait, and can both lanes work? Try admitting a few more together. Compare the time spent waiting with the time spent copying.

## Study notes

Keep the earlier Works comparison intact. The kit profile sets lease and deadline, using the same stock lanes and admission limits. The engine already reserves the connection and disk and applies a slowdown at admission. The application prices the lease and attaches the busy count and service time to the clone. No preset pool size earns credit.

The simulation models one user and database, one lookup per loan and a fixed service penalty assessed at admission. The figures are teaching assumptions. [PgBouncer pool limits](https://www.pgbouncer.org/config.html#default_pool_size) apply per user and database by default. The [PostgreSQL discussion of contention](https://wiki.postgresql.org/wiki/Number_Of_Database_Connections) explains why the useful range depends on the workload.
