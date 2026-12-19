# Scaling and uptime

[Play Moonshot](http://localhost:5173/campaign?chapter=moonshot) · [Watch the installation grow](recordings/moonshot.mp4) · [Replay the six contracts](scripts/moonshot.md)

At a quiet workbench the player should be able to follow a single schematic. At launch the player should be able to point to the bank that went dark, explain which crews it stranded and see what took over. Keep the individual machine inspectable at both scales.

## What the buildings mean

```text
                              Blue service cable
Crew at the dock ── open Sky ───────────────────────► ready Node.js Pod
                 ◄─ drawing ────────────────────────         ▲
                                                             │ placement
Kubernetes controller ─── green scheduling lead ──────────────┘
          ▲                                      one Pod fits one host
          │                                             ▲
   measured demand                             cold boots take 3 s
                                              plus 1 s for a new Pod
```

The service picks a ready endpoint for each read. The two floor jacks belong to the array. One carries application traffic. The other represents the control plane. Start the last goal and pause before the crews arrive. The first Pods are starting with no drawing to deliver. Seek to 25 s on a warm fleet and the reverse is true. The motor can rest while the crews get their drawings. No fictional proxy or extra delay is inserted for the animation.

## A bigger question on each floor

The [Kubernetes cluster overview](https://kubernetes.io/docs/concepts/architecture/) explains placement and the [Service forwarding guide](https://kubernetes.io/docs/reference/networking/virtual-ips/) describes traffic to backend endpoints. The game combines the individual scheduling components in one building and represents the forwarding path with a cable.

| Installation | What the player can try | What exposes the limit |
| --- | --- | --- |
| [Assembly shift](scripts/assembly-shift.md) | Request more workers or change the space each needs. | Empty host slots can be too small to admit a worker. Watch RabbitMQ hand the job to the host that actually runs it. |
| [Launch control](scripts/junior-scenarios.md#launch-control) | Pack replicas, spread them, or arrange independent power for a spare. | A healthy second machine might be idle when the first dies. Follow one crew’s public request to its serving host. |
| [Launch archive](scripts/launch-archive.md) | Divide capacity between reads, downloads and a build backlog. | One design draws most lookups. Two outages test whether accepted work really finishes. |
| [Launch screenings](scripts/overnight-farm.md#a-missing-second) | Share a log collector or fit one with each reader. | One second of missing logs loses 200 records despite timely replies. Isolating the collectors consumes capacity the readers were using. |
| [Mission relay](scripts/mission-relay.md) | Split readers between regions, change address lifetime, and size the private link. | Losing a public entrance reroutes work across a shared link. Later the other region goes dark. |
| [Fleet contract](scripts/fleet-contract.md) | Buy long-lived capacity against several forecasts or rent the difference. | The calendar charges for unused commitments. This view measures a portfolio in hours and days. |
| [Moonshot](scripts/moonshot.md) | Set separate limits for hosts and Pods. Reserve scarce places. Spread the installation over independent power. | The drawing service grows from 300 to 4,600 reads/s. A rental shortage, a lull and a power cut force three different decisions. |

### The trap in adding readers

In [The launch broadcast](http://localhost:5173/campaign?chapter=mission-relay&goal=5), two West readers and three East readers get 3,477 of 4,850 drawings back in time. A third West reader gets work to the private link faster. The line backs up and only **3,350** arrive on time. Doubling the line alone delivers 3,485. Expand both and 4,836 arrive, but the lease costs 20.38 against a budget of 20. Giving up one East reader keeps 4,836 and cuts the bill to 19.58. Another address lifetime also passes. The useful clue is where the same call waits.

### Capacity that can survive a cut

In [A dark launch pad](http://localhost:5173/campaign?chapter=moonshot&goal=6), drag across the sockets to set the host limit. For a more precise change, tap Warm, Reserve, Base or Max and touch a socket. The controls step through supported amounts. Inspect a machine by tapping it without a tool. A reservation holds a place and costs credits throughout the run, even cold. A warm building is ready from the start. It still needs a running Pod to answer a read. An ordinary rental can sell out. The launch prices and response times are fictional game parameters.

| 57,640 reads, 100 ms deadline | Peak returns in one second | On time |
| --- | ---: | ---: |
| Previous winner, one supply | 2,816 | 29.93% |
| Same settings, four supplies | 4,846 | 88.86% |
| Four supplies, more places held and more Pods requested early | 4,903 | 97.26% |

[During the cut](art/moonshot-power.webp) · [After recovery](art/moonshot-recovered.webp) · [Phone view](art/moonshot-phone.webp)

In the third run, 48 Pods serve before the cut. Twelve go dark at 26 s. The other 36 continue serving while replacements boot. At 35 s all 64 hosts are ready, but only 48 Pods are. The last 16 start one second later. A busy second can return more than it received as older requests finish. Step forward once more and the 4,600 arrivals and 4,600 returns match. The bill is 120.32 credits. The 1,578 missed reads still count against the service promise.

## What to try next

Large physical installations are still concentrated in Moonshot. Its 64 sites share a fixed layout, one service and a published read-only drawing. This isolates placement and timing but does not exercise an origin database at this scale. The playback samples completed network trips. The per-second counters include every dispatch and outcome.

A useful next experiment would let the player copy a wired bank of readers, then ask every bank for the latest saved drawing from a shared origin. Try a hot key, stale cached copies and the loss of a zone during a write. Keep the last acknowledged version as independent truth. Compare time without a correct reply, missed requests and recovery of the backlog. First test two banks with existing queues, links, version checks and prices. Increase the bank count only when the player can still find the contested resource and a crew that felt the delay. This is a proposal for playtesting.
