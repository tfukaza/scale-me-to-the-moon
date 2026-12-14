# Nova Seat Map · Part 1 — App outages

*Junior*

Nova Box Office runs its seat map on one Node.js app, and tonight it goes offline for maintenance. Keep the map up through any app outage, then again when ticket sales open and nearly four times as many fans arrive.

The Nova seat map must survive maintenance. Does the remaining app still have capacity when sales open?

## Goal 1 · The night before tickets go on sale

You run the website for Nova Box Office, a concert ticket seller. Tonight fans are checking the seat map so they can pick a section before sales open.

Your team needs to restart the app for a security update. Can fans keep browsing while it’s offline?

NGINX acts as a **load balancer**. It picks an available app from its list of servers. That app reads the seats from PostgreSQL and builds the map.

Tonight the list has just one entry. That Node.js app easily handles 32 requests a second. Would making it faster help during the restart?

| Design | Apps available during restart |
| --- | --- |
| One larger app | 0 |
| Two smaller apps | 1 |

**Scaling up** gives one machine more capacity. **Scaling out** adds another machine, with its own running costs and updates.

At least 90% of fans must get a map within **200 ms**, both during the outage and over the whole run.

Measure shows one outage on the board and tests each app offline in turn. Every test must pass.

PostgreSQL stayed online, but fans lost the only app that could build their map. That makes the app a **single point of failure**.

A second app can serve any fan because both read the same seats. Neither needs to remember earlier visits. That’s a **stateless** app.

## Goal 2 · The ticket office opens

At Nova Box Office, the second app kept fans browsing during maintenance. Now tickets are on sale. Traffic jumps from 32 to 120 map requests per second.

The team’s load test found a bottleneck. Every map needs a database lookup, so even with more apps, PostgreSQL still gets all 120 requests each second.

Once the database keeps up, the next question is how many maps each remaining app has to build. Assume the apps share requests evenly.

| Apps | Per app normally | Per app after a failure |
| --- | --- | --- |
| 2 | 60/s | 120/s |
| 3 | 40/s | 60/s |

If you upgrade just one app, what happens when that one fails?

Test each app offline in turn. At least 90% of maps must arrive within **200 ms** during each outage and across the full run.

To serve this crowd, the surviving apps need two 1× units of capacity between them. Keeping one extra copy beyond the number needed is called **N+1 redundancy**.

| Design | After one failure | Total lease |
| --- | --- | --- |
| Three 1× apps | Two 1× apps | $52/hr |
| Two 2× apps | One 2× app | $60/hr |

With PostgreSQL at 2×, the third app costs less. Upgrading both apps leaves fewer machines to manage.

## What you learned

The same backup that covered maintenance could fall behind during ticket sales. To plan for a failure, subtract the largest app’s capacity before comparing what’s left with peak demand.

Spare capacity costs money even when it sits idle. What would an hour of missed ticket sales cost the box office?

## Review notes

Scaling one app cannot keep it online during a restart. Retain puzzle.
