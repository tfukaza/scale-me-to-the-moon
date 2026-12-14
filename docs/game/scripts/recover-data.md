# Where did the data go?

*Junior*

Keep a customer booking through a database restart and a host replacement.

Nia’s seat survives one restart. Does the replacement Pod find the same disk in another zone?

## Goal 1 · Saved seat

Nia reserves seat 17 at 2 s. At 4 s her database container crashes. At 7 s maintenance replaces the entire Pod. She checks at 6 and 10 s.

A StatefulSet gives the writer a stable identity. Temporary Pod storage survives a container restart here. A persistent volume keeps the record when a new Pod takes over.

## Goal 2 · Move disk

The replacement machine is across town. When H1 goes down at 5 s, Nia checks her booking from the ticket desk.

This volume binds to the first writer’s zone. Another host can mount it in that zone after the writer stops. A separate database replica would be needed to survive a zone outage.

## What you learned

A stable database identity helps locate its disk. The disk holds the rows. A zonal volume can survive a host failure and still be inaccessible from a different zone.

## Review notes

PostgreSQL starts with temporary storage. Check the actual row after each interruption. Retain puzzle.
