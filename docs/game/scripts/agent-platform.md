# Control room

[Play the four shifts](http://localhost:5173/campaign?chapter=control-room). A launch desk handles routine fin orders, urgent capsule disputes and full reviews. Every review needs cone, nozzle and tank checks before a tool call and publication. A crew can leave a job running and check its ID later.

```text
Crews ── submit or poll ── Node.js ── local work
                              │
                          RabbitMQ ── Main ──┐
                              └────── Fast ──┤
                                           Celery ── Redis
                                             └────── PostgreSQL
```

1. **Checks and disputes.** Compare the first capsule with the full review. Running all three checks together occupies slots that a capsule could use. Drag the blue fin tool from Celery to the Node.js roof to spend CPU on routine requests. The rest of Celery stays available. Redis shares review context across workers.
2. **A working tracking ID.** Give every crew an ID within 155 ms. Follow a poll before its row exists. Move that first response later and check both the number of reads and how soon the crew discovers the saved result.
3. **The provider limit.** Two reviews and an urgent capsule now compete for three calls. Diverting a capsule to Fast changes its queue. Fit a worker on that line to take it. Another slot may spend its time retrying a rejected provider call.
4. **A review interrupted.** Which machine remembers the delivery after a crash? Which remembers the checks? Look for a lost ticket at pickup, a redelivery after 500 ms, and an already completed check that ran twice. A stored checkpoint protects the work done before the interruption.

## Where should the fin worker live?

[Watch the two routes](../recordings/fin-worker.mp4) · [Queued fin](../art/fin-press.webp) · [Local fin](../art/fin-local.webp)

1. On the first shift, choose **Finish** and follow **See 11170 ms**. The complaint covers six fin orders. **Watch** follows just the last one. Look for the blue fins with a mint rim. Tap the amber time by RabbitMQ to revisit the wait. The green number at the press totals this order’s charges so far.
2. Move the blue fixture on Celery’s left edge onto the empty Node.js roof. You can also select it and tap the destination. **Watch** again. Does the same order spend less time in line? What work now competes for the API’s CPU?
3. Finish again and follow the expensive review. Try wiring Redis to Celery and compare what the three checks cost. Then ask which jobs can run side by side while the capsule is waiting.

## Follow a review

[Watch the tank check fail and recover](../recordings/job-tracking.mp4). In a running shift choose **Track** at Crews to pin the numbered ticket. **Back** and **Next step** follow the machines. **Next GET** skips to that observer’s next reply. The top line tells you what happened in the system. The label beneath the crane tells you what the crew has actually heard.

- **Which came first, the ID or its row?** In the second shift try First byte with 250 ms polling. Finish and select **See 38 ms**. Go back to the empty SQL lookup at 30 and the ID at 8. The insert at 74 still leaves 404 at the dock. At 422 the crew learns that the review is running.
- **Why is the capsule late?** In the third shift try 2× CPU, three Main slots and one Fast slot with the capsule routed there. Follow the first refusal to the press at 130 ms. Each lit tube represents one call. Tap the amber **Retry** time to step through releases and new attempts. [All three tubes go dark](../art/fin-retry.webp) at 856 ms. Why does the barrier stay up until 876? Take one Main worker off the shift and follow the same capsule again.
- **What survived?** On the fourth shift’s starter, finish and rewind to 656. Step to the next reply at 738. Go back to the crash, change Ack to Done and Tries to 3, then flip Stamps between RAM and SQL. Watch the two pins move between Celery and PostgreSQL as you rewind. At 1,156, RAM needs both earlier checks again. SQL lets the tank retry proceed with those results intact. An earlier build with different timing will tell a different story.

[Measured playthrough](../campaign-playtest-report.md#control-room-and-flight-computer)

## Author notes

Synthetic timings and token costs. One step may be interrupted and charged again. The broker models connection loss and bounded redelivery. Payment retries are provided by the tool.

- https://learn.microsoft.com/en-us/azure/architecture/patterns/async-request-reply
- https://www.rabbitmq.com/docs/confirms
- https://docs.langchain.com/oss/python/langgraph/persistence
- https://www.anthropic.com/engineering/multi-agent-research-system
