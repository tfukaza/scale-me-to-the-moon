# Comet Parcel · Part 1 — Dispatch desk

*New Grad*

Comet Parcel scans urgent and routine parcels into one queue for two workers. Balance both delivery deadlines on a fixed budget.

The express truck leaves first. How many routine parcels remain when the second truck leaves?

## Goal 1 · The morning truck

You’re a backend engineer at Comet Parcel, a delivery service. Each morning the depot loads an express truck first and a truck for routine deliveries later.

At the counter, a clerk scans each parcel. Before it can leave, the depot needs to print its label and update its tracking record.

Today the night shift has left eight routine parcels on the counter. Just as the clerk finishes scanning them, the express parcels arrive. One holds Lina’s replacement passport.

If labels come out in scan order, the express team might have to wait for all eight routine labels. How can the depot keep both trucks moving?

Why are eight labels still waiting if the clerk has finished scanning? Scanning and printing are separate steps. The scanner could wait for each label to print. The clerk would know the job was done, but everyone in line would wait too.

Instead, the depot sends a short message with the parcel number and the work to do. Once the message is accepted, the clerk can scan the next parcel. Lina’s label might still be waiting.

Printing the label and updating tracking make up one **task**, or job. A **task queue** holds messages describing jobs until someone can take them.

**RabbitMQ** is the depot’s **message broker**. It accepts those messages, keeps them in the queue and delivers them to programs that do the work.

A **worker** is a program that runs jobs in the background. The depot runs two workers using **Celery**, a Python tool for running tasks. Each worker connects to RabbitMQ and handles one parcel per second here.

The depot’s Node.js app is the **producer**. It sends RabbitMQ a message in the format Celery expects. The board starts where these messages arrive over Public fiber.

The clerk scans the shipping service on the parcel. Node.js includes that service in the job message so the depot can tell the two groups apart.

Example message · simplified

```
task: prepare_parcel
parcel_id: 42
class: urgent
```

The **job class** tells the depot which group parcel 42 belongs to. The depot still needs a rule for choosing which group goes next.

Switch between A free and B free. Either worker can print Lina’s label, but only one receives her job.

The depot starts with **first in, first out** (FIFO). The oldest waiting job goes next. That’s easy to explain to customers when every parcel has the same deadline.

| Time | Two workers | Waiting |
| --- | --- | --- |
| 0 s | Start parcels 1 and 2 | 6 routine |
| 1 s | Start parcels 3 and 4 | 4 routine and 2 urgent |

Lina’s passport is one of the first two urgent parcels. How long before a worker can start her label?

The depot measures time from each scan until the label and tracking record are ready. Finish at least **7 of 10 urgent** jobs within 2 seconds each.

Finish at least **5 of 8 routine** jobs within 6 seconds each. The two workers already cost the full $10/hr budget.

Starting at 1 s, two urgent parcels arrive every second for five seconds.

Watch the waiting count at **RabbitMQ**. When both workers are busy, which parcels miss their truck under FIFO?

With two workers, the eight routine jobs take four seconds. Lina’s scan arrives at 1 second and her deadline is at 3 seconds. Neither worker can even start her label by then.

The queue lets the clerk keep scanning, but it can’t print labels any faster. A third worker would cost another $5/hr.

You can change the depot’s **scheduling policy** on the RabbitMQ panel. The depot implements these rules in its application.

**Strict priority** always picks the preferred group first. **Weighted 2:1** gives that group two turns, then the other group one, while both have jobs waiting.

With **None** selected, neither group gets special treatment. Preferring **Routine** would keep the night shift’s head start. Preferring **Urgent** lets Lina jump ahead of waiting parcels.

Try Strict priority with Urgent first. The workers finish their current jobs before switching. How many routine parcels still make the second truck?

Two urgent jobs arrive every second. That’s enough to keep both workers busy. With strict urgent priority, only the first two routine parcels meet their deadline.

This rush ends. If it continued forever, routine jobs could wait forever too. That risk is called **starvation**.

With **Weighted 2:1** and urgent first, a routine parcel gets the third turn. If one group runs out of jobs, the other gets every turn.

Some urgent parcels will wait longer. Check whether the depot can afford that delay and still fill both trucks.

## What you learned

Lina’s passport waited behind eight earlier scans under **FIFO**. Giving urgent parcels priority got them moving sooner, but each turn they took was a turn the routine truck lost.

If urgent parcels kept coming, routine jobs could wait indefinitely. That’s **starvation**. Giving routine parcels a regular turn protected both trucks without hiring another worker.

## Review notes

RabbitMQ and two Celery workers are wired. Retain puzzle.
