# Nova Seat Map · Part 2 — Keep three running

*Junior*

Nova’s seat map survived an app restart. Can it survive losing the machine underneath it?

Nova survived an app restart. What if the host disappears, then the power supply shared by both hosts?

## Goal 1 · Host loss

Ticket buyers send 170 requests per second through the web Service. Host H1 loses power from 6 to 12 s. One Node.js unit handles 88 requests per second.

The control plane asks for replicas. A Service forwards requests to ready copies, which take one second to start. If a host fails, the controller creates new Pods elsewhere. Each needs enough space on one host.

## Goal 2 · Zone loss

Both machines use the same power supply in zone A. Maintenance takes all of zone A offline from 6 to 12 s.

A zone is a group of machines that can fail together. Moving a machine to another zone makes it independent of this power outage. Spread by zone keeps copies apart when possible.

## What you learned

A Service follows ready Pods as they change. Spread replicas and leave room for replacements. Spare space on the wrong host cannot keep a service online.

## Review notes

Two hosts can share one failure domain. Retain puzzle.
