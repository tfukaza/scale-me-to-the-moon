# App outages

The original capacity challenge started from different hardware depending on how the player entered it. A direct link supplied a 2× database. A player who completed maintenance carried a 1× database into the sale, where upgrading both apps delivered zero timely reads. The revised direct starter matches the installation earned through maintenance. The sale has a $60/hour ceiling, which admits two distinct designs and gives overprovisioning a visible cost.

## Two complete playthroughs

I opened the Junior desk from the title screen in fresh Chromium sessions at 1440 px and 390 px, read the primer and measured lessons, and followed each chapter to its completion badge. I used Build to place Node.js, connected the two cables in the inspectors, and used the shared toolbar to measure. Keyboard activation opened the floor machines. Both sizes completed without page errors. [Phone brief](../../screenshots/junior-depth/app-outages/390-01-maintenance-brief.jpg) · [Worked lesson](../../screenshots/junior-depth/app-outages/390-04-sale-lesson.jpg) · [Phone desk after completion](../../screenshots/junior-depth/app-outages/390-08-junior-desk.jpg)

| Workload and installed change | Observed result |
| --- | --- |
| Maintenance, one app | Losing the serving app prevents a timely read. |
| Maintenance, second app connected to the gateway and database | All app-fault cases qualify. The installation carries into the sale at $32/hour. |
| Sale, inherited hardware | The first missed reader at 6 s encounters a full PostgreSQL queue. |
| Sale, PostgreSQL increased to 2×, apps still 1× | The first missed reader at 6 s gets a late reply after waiting at Node.js. The installation costs $44/hour. |
| Sale, two 2× apps and 2× storage | All eligible outages pass at $60/hour on desktop. |
| Sale, three wired 1× apps and 2× storage | All eligible outages pass at $52/hour on the phone. |

The same 120 reads/s arrive in each sale replay, with 1,440 offered during each 12-second outage. A representative failure plays on the board. The result grades each eligible app, orders cases by timely-read rate and identifies a missed reader or a lease overrun. [Storage bottleneck](../../screenshots/junior-depth/app-outages/1440-05-storage-pressure.jpg) · [App bottleneck](../../screenshots/junior-depth/app-outages/1440-06-app-pressure.jpg) · [Vertical scaling](../../screenshots/junior-depth/app-outages/1440-07-qualified.jpg) · [Horizontal scaling](../../screenshots/junior-depth/app-outages/390-07-qualified.jpg)
