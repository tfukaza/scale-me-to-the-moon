# Reading the machines at 1×

This was an independent desktop playtest by a coding agent, with no human participants. Runs started from the title in a fresh Chromium profile at 1440 × 900 and DPR 1.25. I watched the floor with the inspector closed, then paused, rewound and compared the marks with the visible motion. The observations below separate visible clues from facts that required the journal.

## The export queue

In [The export queue](http://localhost:5173/campaign?chapter=overnight-farm&goal=2), leave the GPU settings alone and change **Start worker** to **5 s**. A blue fan and its single bronze reel share a clamp. In the five-slot rack the violet worker leaves at 3,004 ms. The dark slot stays open until the next worker starts at 5,000 ms and turns violet at 6,000 ms.

| App slots | Logging | On time | Packages | Logged | Credits |
| ---: | --- | ---: | ---: | ---: | ---: |
| 5 | Sidecar | 88.94% | 10 | 3,024 | 7.7 |
| 5 | DaemonSet | 100% | 10 | 3,400 | 7.7 |
| 7 | Sidecar | 100% | 10 | 3,400 | 9.1 |

Two fan and reel pairs leave one slot, too little for a third pair. The extra fan on the seven-slot return row has its reel on the opposite side, toward the back of the deck. Both halves remain together as the worker comes and goes. The repeated colors suggest a pair at desktop scale. The small clamp is harder to see. The result **Apps 4/5 · 2 Node.js + 2 sidecars · Node.js needs 2** confirms the prediction. The shared logger costs the same on the five-slot rack, yet frees enough room for all three app Pods and the export worker.

## Two signed copies

In [Breaking news](http://localhost:5173/campaign?chapter=breaking-news&goal=1), watch the right side of PostgreSQL while the first pallet returns. The primary commits at 45 ms. With **Local**, the customer already has paper at 53 ms while the sealed box is still upright in the jaw. With **Both sites**, the same box moves on the same schedule but the customer has to wait. Both copies leave at 125 ms in their respective runs and reach the second drive at 129 ms. It commits at 132 ms, acknowledges the writer at 136 ms, and the second policy releases a client receipt at 144 ms. The number of receipts stays at two. The number confirmed after remote application rises from zero to two.

The housing stays planted in both runs. The jaw alone cannot reveal the acknowledgement policy. Watch the dock as well as the writer. The next pending edit can occupy the jaw before the previous edit gets its reply, so an empty jaw is a poor predictor of durability.

In [One tank, 100 kits](http://localhost:5173/campaign?chapter=product-catalog&goal=3), **Embed · later** acknowledged the edit after 3 ms. The receiving deck was clear before the first return. At 240 ms kit 149 arrived with a red clamp under just the tank. The next kit, 148, had an unmarked tank. This is recognizable as a bad part before inspection. The exact revision needs the receipt. One old tank left 5/6 correct. **Tag** plus **Join master** kept the 3 ms save and delivered 6/6.

## Fetch the edition

In [Fetch the edition](http://localhost:5173/campaign?chapter=second-region&goal=3), choose two Edition Pods and **East/edition**. Keep DNS weighted. The old floor started the first public pulse before arrival and reused the same seconds counter for unrelated customers. It also described reused addresses as new DNS decisions. The updated replay follows the actual public crossing, carries the same job ID through the private dependency, and holds an empty tray at the caller while the answer is outstanding. Only sampled requests have a tray. Its presence does not represent API queue depth.

| One-way delay | Address TTL | On time | WAN crossings | Credits |
| --- | ---: | ---: | ---: | ---: |
| 120 ms | 0 s | 81.48% | 1,338 | 8.48 |
| 40 ms | 6 s | 84.57% | 997 | 7.79 |
| 40 ms | 0 s | 97.68% | 1,343 | 8.49 |

With 40 ms links and no cached address, follow Sky #7. The public hop starts at 2,000 ms and reaches West at 2,004. The waiting tray appears at 2,015.36. The outbound WAN leg reaches Editions at 2,060.36. Sky #8, an East-local call, returns first at 2,045.39. The private answer to #7 reaches West at 2,127.09. The tray clears before the crew receives the reply at 2,131.09.

With 120 ms links, #7 reaches its 200 ms deadline on the WAN return. There is no cut or broken plug. With a six-second TTL, a crew reuses West at 5,006.67 ms during the public outage. A different crew can still reach East. The failed design now selects **Cached West · public fiber down**, pointing to DNS. The private cut at 8–9 s independently stops new calls. At 10 s power loss interrupts actual calls in flight. The physical split and the waiting tray can be recognized in motion. Identifying which address was reused, or learning the exact deadline, still requires the result or the journal.
