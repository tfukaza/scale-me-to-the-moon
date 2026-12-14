# Nova Capacity · Part 1 — Opening night

*Junior*

Time cloud capacity for Nova’s ticket sales and handle an unexpected encore.

Nova’s seat map can survive a host failure. Can it handle opening time if the next machine still has to boot?

## Goal 1 · Scheduled nodes

Sales jump from 40 to 320 seat checks per second at 8 s. A rental needs three seconds to boot. The show ends at 16 s.

Each blue loading bay is one cloud machine. Always starts warm, scheduled boots at a chosen second, and automatic waits for a Pod that cannot fit. On-demand billing includes startup and idle time.

## Goal 2 · Autoscale web

An unexpected second show draws 320 checks per second from 5 to 21 s. Cloud capacity is available when a Pod needs it.

Horizontal Pod autoscaling (HPA) reacts to last second’s demand. Each unit targets 66 requests per second, leaving headroom. A Pending Pod can trigger an automatic host. A managed pool leases only the units requested.

## What you learned

A Pod autoscaler asks for copies. A node autoscaler supplies somewhere for them to run. Both take time, and ready machines cost money even when idle.

## Review notes

A pending replica still needs a compatible host and startup time. Retain puzzle.
