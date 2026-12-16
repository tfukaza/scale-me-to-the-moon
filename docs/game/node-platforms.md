# What fits on a Node.js platform?

[Watch nine desktop examples at 1×](recordings/inside-node.mp4). Start with [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1). Watch the left jack when the second preview arrives. One lookup is waiting, so the host loses the next box. Try making the processor faster. Undo and try another floor.

## Read the shape first

![A Blender job on Node.js, a dedicated Blender, a Celery platform and a dedicated FFmpeg at the same scale](art/platform-roles.png)

| What you see | What it does |
| --- | --- |
| 4×4 Node.js | Takes requests and runs installed tools. The speed dial shortens each CPU operation. |
| A second floor | Copies the fitted tool and adds a lane. Edits on the roof apply to all floors. A host failure takes down the whole stack. |
| 4×4 Celery | Runs subscribed work. The press and its pickup positions sit above the deck. |
| 2×2 Blender or FFmpeg | Runs a specific task. Each occupied cassette represents a real slot. A green reel belongs to FFmpeg. |
| FFmpeg + S3 | This combined machine keeps its 3×3 foundation for the archive drawer and eight ports. |

The screen projection uses 24 by 14 art pixels per tile step. The widths are 192, 144 and 96 pixels at native scale. Positions, cable anchors, selection corners and construction previews use the same footprint. Two floors share an 88-pixel steel frame. A second frame supports a third floor.

## Play the two rushes

Select Node.js, pick up its local tool and click its seat on the roof. Removing the tool sends future jobs to RabbitMQ. Place a worker, rent two slots and draw fiber between RabbitMQ and the worker. Leave it disconnected for one run first. The host can serve all four lookups while its four background jobs sit in the broker. Removing the worker or changing the floor count updates the lease. Undo restores the installation.

Both [Preview rush](http://localhost:5173/campaign?chapter=render-farm&goal=2&extra=1) and [Scan rush](http://localhost:5173/campaign?chapter=upload-intake&goal=2&extra=1) ask for four lookups within 80 ms each and four jobs by their individual deadlines. Each cell shows timely lookups followed by timely jobs.

| Design | Rent per hour | Preview | Scan |
| --- | ---: | ---: | ---: |
| Local, one 1× floor | $8 | 1 + 2 | 1 + 2 |
| Local, one 3× floor | $24 | 0 + 4 | 4 + 4 |
| Local, three 1× floors | $24 | 4 + 4 | 4 + 4 |
| Two disconnected workers | $20 | 4 + 0 | 4 + 0 |
| One subscribed worker | $14 | 4 + 3 | 4 + 3 |
| Two subscribed workers | $20 | 4 + 4 | 4 + 4 |

At 1×, accepting a job takes 10 ms. A lookup takes 20 ms. A preview needs 500 ms and a scan needs 160 ms. The lookup arrives 50 ms after the background job. At 3× the first preview still occupies the CPU until 170 ms, past the lookup deadline at 130 ms. A scan frees it at about 56.67 ms. Three floors let another lane start the lookup immediately.

A separate worker costs $6 per slot. With a 1× app and a free worker the first job spends 10 ms on intake, 4 ms reaching RabbitMQ and 4 ms reaching the worker. It finishes at 518 or 178 ms. Moving buildings leaves both hops unchanged. In the quiet shifts [Preview on a budget](http://localhost:5173/campaign?chapter=render-farm&goal=1&extra=1) and [Scan on a budget](http://localhost:5173/campaign?chapter=upload-intake&goal=1&extra=1), one local CPU finishes all eight requests for $8. An idle rented worker puts the same installation over budget.

## Try the same ideas on different work

- In [Two at the gate](http://localhost:5173/campaign?chapter=morning-edition&goal=2&extra=1), the first two requests arrive together at 4 ms. A faster processor still has just one place. A rack or a second floor admits both pairs. The replication cable updates the shelf. The public query cable sends reads there. Sending Rae to that same shelf returns the old kit. Sending her receipt to the primary while visitors use the replica clears 8/8 for seven credits.
- In [The second host](http://localhost:5173/campaign?chapter=guestbook&goal=1&extra=1), local files save two hops on the first host, 45 ms versus 53 ms. The other host still holds v1. SQLite scores 1/2, a shared PostgreSQL database scores 2/2 and releasing that database with remote reads selected scores 0/2. In [One file, twelve kits](http://localhost:5173/campaign?chapter=catalog&goal=1&extra=1), a single local drive scores 3/12 and the two remote drives score 12/12.
- [Video Site](flight-workshop.md#follow-a-build-from-rabbitmq-to-s3) has two safe $43.64/hr builds. The local encoder frees the CPU while S3 finishes the write. The dedicated build serves reads sooner and finishes one fewer package.
- [Agent platform and Four judges](worker-contention.md) use measured API reservations. A local review now competes with registration and polling. Excess polls can fill the eight-place intake before workers finish the job.

The separate speed and floor controls appear together in the rushes and the replica experiment. Other chapters keep their existing equipment and budgets. Admission limits come from the installed slots and waiting space in the relevant workload. The eight-place intake belongs to the polling exercise.

## Recording guide

| Seconds | Follow |
| ---: | --- |
| 0–4 | Preview intake and lost count |
| 4–10 | Three floors working on the same host |
| 10–14 | Local SQLite |
| 14–17 | FFmpeg on the application |
| 17–21 | Local refund |
| 21–26 | Return drawer and send positions |
| 26–29 | Standalone Blender |
| 29–32 | Celery |
| 32–36 | FFmpeg A |

Reproduce with `node tools/art/lunar/verify-local.mjs` and `node tools/art/lunar/record-pace.mjs local`. The desktop recording contains 1,080 frames at 30 fps. The first tool compares real clicks, drag placement, cables, pause, resume, Undo and reload in disposable browser profiles.
