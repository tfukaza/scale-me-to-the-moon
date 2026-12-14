# Build an AI agent platform

Orbit Supply wants one service for Maya’s support cases and Jo’s code reviews. How would you keep short requests responsive while expensive work survives a broken connection or a deployment?

## Two teams, one platform

Maya’s routine refund fits the small local model. Her dispute needs a specialist. Jo’s revision requires context, three independent checks, a tool call and one published report. A worker that can read the shared summary saves input tokens. Running checks together can shorten one review but make Maya wait.

Node.js handles unmatched work locally. RabbitMQ delivers accepted jobs to Celery. PostgreSQL is the source of truth for both teams. Whoever finishes a run must record the result there. The payment service already makes repeated submissions safe.

Predict which queue will grow. Compare one extra slot against the same traffic. Check which results arrived and how much work you bought.

## Where is my agent?

Maya closes her browser while the investigation runs. She needs a ticket she can reopen. A POST can answer before the run exists, after the handoff or after the work finishes. Compare the first status read and the wait for the ID. Every GET competes with new submissions. Would a slower poll still tell Jo in time?

## The Monday backlog

A release fills the queue before support opens. The provider has only three simultaneous model calls. A fourth call has to retry. Compare shared capacity with reserved workers. Which queue waits and which hardware sits idle?

## Resume from the crash

A worker dies midway through a check. Another loses its connection waiting for a tool. The queue may still have the delivery, but what does the replacement know? Compare the last saved step with the next step it runs. Measure repeated work and recovery time alongside the original promises.

## Author notes

Synthetic timings and token costs. One step may be interrupted and charged again. The broker models connection loss and bounded redelivery. Payment retries are provided by the tool.

- https://learn.microsoft.com/en-us/azure/architecture/patterns/async-request-reply
- https://www.rabbitmq.com/docs/confirms
- https://docs.langchain.com/oss/python/langgraph/persistence
- https://www.anthropic.com/engineering/multi-agent-research-system
