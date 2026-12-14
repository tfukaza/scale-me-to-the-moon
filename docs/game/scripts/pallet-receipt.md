# The second purchase

*Pallet Yard · independent experiment*

Can you tell a duplicate delivery from a second purchase by the same person?

At Moonrise Market, Maya buys a diamond and a circle. She earns one stamp per purchase. Two diamonds and no circle would be the wrong reward even if the total looked right.

RabbitMQ hands a slip to a worker. The worker can acknowledge it as soon as it takes the slip, or wait for a PostgreSQL write. An acknowledgement, or ACK, lets RabbitMQ discard its copy. The first worker crashes before saving the diamond. Watch for a slip in the jaws. Can it try again?

Now watch the circle. The worker saves it but loses its connection before it can send a late ACK. If the slip comes back, the stamp press needs a way to tell which work it has already done. A blank die prints on every delivery. The buyer die recognizes Maya. The purchase die recognizes the mark on her slip. Which two deliveries should count as the same work?

Try your design against both interruptions. Look for one diamond and one circle in the receipt rack and an empty broker. After success, explain why the same purchase can travel twice and earn one stamp.

## Design and scope

- The universal engine already owns time, fixed-cost fiber, broker settlement, eligibility, requeue and the indexed store. Reuse those resources. No new timer or delivery rules.
- The application composes the worker lab's insert keys with the yard's normal write route. A committed row is the reward. One keyed insert has no separate external effect. A second fixture uses independent meter readings from the same device.
- The scenario supplies two orders, failure positions, retry delay, attempt cap, deadline and the starter ACK and key. Grade each ticket's committed rows and confirmation. Neither a total nor a particular configuration earns a pass.
- The preview shows a retained copy at RabbitMQ and one paper slip per ledger entry at PostgreSQL. The initial delivery and a retry share a mark. A failed first attempt can leave paper and a retained copy at the same time.

The interview prompt is the [duplicate side effect after a timeout](https://seeitflow.com/system-design/intermediate/payment/interview-perspective). The model narrows it to one database. RabbitMQ [requeues unacknowledged deliveries on channel closure](https://www.rabbitmq.com/docs/confirms). An early ACK stands for discarding the broker copy at handoff. The fictional delay and two-attempt limit are level data. The stamp models a unique insert with [PostgreSQL conflict handling](https://www.postgresql.org/docs/current/sql-insert.html). The exercise makes no guarantee about external payments or exactly-once delivery.
