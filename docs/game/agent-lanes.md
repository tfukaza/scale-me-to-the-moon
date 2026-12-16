# Agent platform · Who takes the next job?

## First attempt by a playtest agent

I opened Campaign → Chapters → Staff → Build an AI agent platform in fresh desktop Chromium. At 1× I could see the RabbitMQ line moving. Celery showed two identical drawers with only one Main slot rented. I had to open its menu to tell which work it could accept. This was an agent observation. No independent human playtest was conducted.

The 4×4 Celery deck now repeats RabbitMQ's shapes. Each turquoise diamond on the right edge takes Main work. The single amber circle on the left takes Express. White means occupied, including provider backoff. An idle paid slot keeps its color. The press still illustrates one operation at a time. The sockets show simultaneous occupancy.

## Reproduce the decision

Start with two Main slots, parallel checks, local fin work and Redis. On the quiet goal use one API CPU and return the result on completion. On [The Monday backlog](http://localhost:5173/campaign?chapter=agent-platform&goal=3) use two API CPUs, return the ID at enqueue and poll every 250 ms. Change **Express slots** on Celery and **Capsule requests** on RabbitMQ separately.

| Shift | Main + Express slots | Capsules | Saved | Slowest support | Lease/hr | Outcome |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Quiet | 2 + 0 | Main | 12 | 790 ms | $35 | Pass |
| Quiet | 2 + 1 | Main | 12 | 790 ms | $40 | Over budget |
| Quiet | 2 + 1 | Express | 12 | 422 ms | $40 | Over budget |
| Monday | 2 + 1 | Main | 15 | 1,548 ms | $48 | Late support |
| Monday | 2 + 1 | Express | 15 | 418 ms | $48 | Pass |
| Monday | 3 + 1 | Express | 15 | 1,168 ms | $53 | 15 provider retries, late support and over budget |

Buying the specialist leaves the slot idle until the queue sends it work. On Monday, changing only the route cut polls from 498 to 396. All 15 records became visible in both designs. A further replay with Express routing and no specialist left three jobs stranded. Another with all three slots on Main cost the same $48 and took 1,148 ms for support.

## Check the handoffs

- On Monday both Main pickups light at 60 ms. The first capsule leaves the upper rail at 126 ms and lights Express at 130 ms. Both diamonds clear at 456 ms and refill at 460 ms. Express clears at 476 ms. The shared runner reports the worker and slot it actually reserved. A capsule routed to Main therefore lights a diamond even though its request is urgent.
- With four slots the provider rejects the fourth simultaneous model call. Its 150 ms hold starts at dispatch. The Express light stays on from arrival at 130 ms until 276 ms, then relights at 280 ms after the next pickup.
- In **Resume from the crash**, Main 1 releases its task at 656 ms. The retry leaves RabbitMQ at 1,156 ms and reaches Main 1 at 1,160 ms. All 15 results become visible with zero repeated checks.

## Verification

The comparison used isolated campaign saves seeded from the reference builds. I changed the settings through the game, checked Targets, undid the fourth slot and reloaded the passing Monday build. At 1× pause held the replay still and resume advanced it. Returning to 130 ms produced a pixel-identical crop. The pickup lamps stayed clear of cable jacks at 1360×810 and after resizing to 950×700 at DPR 1.25. [Replay tests](../../app/src/lib/pallet/works/__tests__/staff-ai-lanes.test.ts) cover all 12 pool and routing combinations, including rewind and retries.
