# On call

*Junior*

You are on call at Pulse Fitness when the class schedule slows down at 7 a.m. Find out whether requests pile up at the app or the database before you fix it, then do it again on a busier Saturday.

A slow class schedule can mean a busy app or a busy database. Trace the wait before paying for more capacity.

## Goal 1 · The early shift at Pulse Fitness

You’re the engineer on call at Pulse Fitness, a chain of gyms. Members pick a class online before reserving a spot. At 7 a.m. booking opens and Sam can’t get the cycling schedule to load.

NGINX routes requests to Node.js. PgBouncer provides ten shared database connections. One app faces about 100 page views a second. Instructors are also changing class details and reopening the pages to check their edits.

Each database **core** can process a query. The queue tells you who’s waiting. Core activity tells you how hard the database is working.

| Example symptom | Where to look |
| --- | --- |
| App queue grows, cores idle | Node.js |
| Queries pile up, cores busy | PostgreSQL |

A service that cannot keep up with arriving work has reached **saturation**. Compare the app queue with **Database cores busy at peak**.

Serve 95% of pages within 200 ms. Both edits must be visible to their authors. Stay within $50/hr.

On the original board Node.js handles about 88 requests per second. Even at peak, PostgreSQL uses only 73% of its processing capacity. Buying more database capacity leaves the app queue untouched. Another app can share traffic but needs routing. Scaling the existing app costs the same here.

## Goal 2 · Saturday at Pulse Fitness

Pulse Fitness is running a half-price Saturday sale. Your team has expanded from one app to three, yet Sam’s cycling schedule is slow again.

All three apps send queries to the same PostgreSQL server. Expect about 160 reads per second across 3,000 classes while instructors edit the schedule.

**Throughput** is how much work finishes each second. A short burst can exceed capacity without causing lasting delays if the queue drains afterward.

Example · one second with no drops

```
queries received = 160
queries finished = 120
extra unfinished = 160 - 120 = 40
```

If that gap persists, even requests from an idle app have to wait. Compare **Database asked at peak** with **Database answered at peak** and check the page deadline.

Serve 95% of pages within 200 ms. Both edits must be visible to their authors. Stay within $70/hr.

Another app would send more work into the same database queue. For $12/hr, what would two extra cores do to the gap between arriving and completed queries?

## What you learned

A slow page tells you where customers feel the delay. Compare the queue at the app with work at the database during the same burst. Adding workers upstream can send even more work to a busy database.

## Review notes

A tuned pool is provided for both incidents. Retain puzzle.
