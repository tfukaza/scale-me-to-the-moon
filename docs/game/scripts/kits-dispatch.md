# Dispatch desk • Shuttle pickup

The dock has two Celery workers. A worker spends a second preparing one part. RabbitMQ already holds eight tanks for the cargo shuttle. Two urgent nozzles arrive each second from 1 s through 5 s. Can the crew finish seven nozzles within two seconds of arrival and five tanks within six?

Follow nozzle 9. With tanks on every contested turn it waits for the eight earlier tanks. Now give every contested turn to nozzles. Watch the tanks still waiting at 6 s. Both designs eventually finish the same eighteen orders on the same $10/hr lease.

Fit three repeating turns on the queue. A free worker takes the only available part if there is no competition. Count both kinds on time. Weighted dispatch shifts waiting between customers without adding capacity.

On a win, inspect nozzle 15. It arrived at 4 s and finished at exactly 6 s. A tank finished on the other worker at that same moment. The board can clear even when six customers are late. Which two quotas did the dispatcher keep?

## Model notes

The [original lesson](dispatch.md) covers the producer, broker and workers. The profile maps its two classes to part stamps and keeps arrival times and deadlines. The application routes by the first piece of the job and checks each worker's output against the order. BrokerQueue, WorkDispatcher and WorkerSlots retain ordering and time. The turn wheel represents a custom dispatcher. [RabbitMQ priority behavior](https://www.rabbitmq.com/docs/priority) depends on queue type.

## Playtest • 14 December

In a fresh 390 × 844 touch browser, the first missed nozzle was #9, delivered in 4 s. Putting nozzles on the first two turns and tanks on the third raised timely nozzles from 0 to 7 with 5 tanks still on time. Tank #8 took 9 s even on that passing run. The quota allows some misses. A controlled replay with nozzles preferred on all three turns completed 10 nozzles and only 2 tanks on time. Every design processed 18 parts.
