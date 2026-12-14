# Lost acknowledgement

## Design challenge

Maya earned points once. Follow her order through a lost acknowledgement and then through a storage outage. Compare the retry count with the balance actually saved.

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Orbit Supply awards loyalty points after checkout. Make sure every valid order earns points exactly once, even after a worker crashes or a store goes offline.

Maya’s credit survives a retry only if workers agree on which order was saved. Compare a crash before commit with one just after.

## Goal 1 · Welcome to Orbit Supply

You’ve just joined the backend team at Orbit Supply, a shop for stargazers. Tomorrow the shop launches its loyalty program.

Maya is buying a telescope. She’s counting on the points from this order to get a discount on an eyepiece.

Maya used to wait at checkout while the shop updated her balance. Now checkout queues a job in RabbitMQ and lets her leave. One of two Celery workers adds the points in PostgreSQL.

A **commit** makes the database change permanent. An **acknowledgement** is a separate message from the worker telling RabbitMQ it can remove the job.

In the launch test, one worker stops before it saves the points. Another stops just after saving them. Can a replacement tell which order still needs credit?

There’s also a **malformed job**, a message the worker can’t read. The team needs to **quarantine** it, setting it aside for inspection so other orders can finish.

Maya earned 10 points. A retry must never turn those 10 points into 20. Test seven jobs in 12 seconds.

A write is **settled** when the database has saved the change and the queue has its acknowledgement.

- Settle all six valid writes.
- Make zero duplicate writes.
- Quarantine the one malformed job so it stops retrying.

On the original board, only five of six valid jobs settle. What happens to the order that loses its worker before the save?

**On handoff** lets the queue forget a job immediately. That avoids repeat deliveries, but a worker can lose the job before saving it.

**After commit** keeps the job until the worker confirms the save. The queue can retry missing work. What if the save succeeds and the acknowledgement gets lost?

Imagine Maya’s order is job 2. PostgreSQL saves her points but the acknowledgement never reaches RabbitMQ. RabbitMQ can send the same job again. That’s called **redelivery**.

Compare **Settled writes** with **Duplicate writes**. A job can finish successfully and still change a balance twice.

The order ID can serve as an **idempotency key**. Saving it alongside the balance change takes space, but lets any worker recognize a retry. A new order gets a new key, so Maya can earn points again.

| Example | First delivery | After retry |
| --- | --- | --- |
| Add every time | 10 points | 20 points |
| Recognize order 2 | 10 points | 10 points |

The second row demonstrates **idempotency**. A write is **idempotent** when repeating it has the same effect as doing it once.

The worker stores the key in a PostgreSQL **receipt**, a record of the credit. A unique constraint prevents two workers from creating a receipt for the same order.

Example transaction · pseudocode

```
begin transaction
  if new receipt(order_id=2)
    add 10 points to Maya
commit
```

Creating the receipt and adding points must succeed or fail together. This is **atomicity**. A retry finds order 2 already recorded. The worker still owes RabbitMQ an acknowledgement.

A second attempt can recover a job after a crash. A malformed job fails every time. Each extra attempt occupies a worker until the queue finally sets the job aside as a **dead letter**.

You’re in charge now. Choose how to handle repeated writes and how long to keep trying. Measure your design against all three targets.

## Goal 2 · One account is out of reach

In Orbit Supply’s next test, the database **shard** holding one customer’s balance goes offline until 6 s. Meanwhile a malformed job keeps failing. How can the workers tell when to give up?

Workers can still exit before saving or just after. Keep your earlier protection against missing or duplicate credits while the database recovers.

On RabbitMQ, **Maximum attempts** includes the first try. **Retry delay (s)** is time spent waiting after a failed attempt before the job can return to a worker.

Example with a 4 s delay

```
failure at 1 s
retry eligible at 1 + 4 = 5 s
```

If the workers are busy, the retry may start later. In the attempt history for **change-3**, compare when each write finishes with the shard’s return at 6 s.

Settle six valid changes once each by 12 s. Quarantine only the malformed job.

Immediate retries can exhaust the delivery limit before recovery. Longer spacing saves attempts but can delay quarantine past the deadline.

Use the attempt history to predict which jobs will reach their final try before the shard returns.

## What you learned

A crash after saving points can cause the queue to deliver the same order again. An **idempotent** update leaves the balance unchanged on retry.

Retry temporary failures. Set malformed jobs aside so they stop competing with valid orders.

## Review notes

A recorded result survives a restart. Decide whether repeating its effect is safe. Share receipt handling.
