# System design interview practice

Use each question twice. First sketch a request and say what the customer should observe. Then introduce the failure, keep the demand fixed and ask what evidence would change the design.

The [System Design Primer](https://github.com/donnemartin/system-design-primer) and [Hello Interview practice catalog](https://www.hellointerview.com/practice/system-design) cover recurring backend exercises. The community prompts linked below give examples of newer AI questions. They are a useful sample for curriculum design. They cannot establish employer frequency or a ranking. The incidents and scoring suggestions here are original practice variations.

## Play now in Scenarios → Staff

| Question | Pressure to introduce | Evidence to defend |
| --- | --- | --- |
| [Code review agent](https://www.hellointerview.com/community/questions/ai-code-review-agent/cmp7g95qo0t0s09adxaj6ec4a) · How should a review agent share workers with a support desk? | One revision needs three independent checks. A local refund uses 200 tokens and a specialist uses 600. | In Two teams, one platform, compare completed refunds with published reviews. Count tokens per wave and trace the final write. |
| How can a caller track a run after closing a tab? | Three dashboards read the same ID immediately. Returning too early risks a missing record. | In Where is my agent?, compare the POST and first GET, then count status reads and time to the last observer. Explain what [an asynchronous response](https://learn.microsoft.com/en-us/azure/architecture/patterns/asynchronous-request-reply) promises. |
| How do you keep urgent work moving under a model quota? | Two revisions can issue six checks against three concurrent calls. | In The Monday backlog, compare queue wait, retries and worst support delay. Explain when parallel checks help. [Anthropic’s research agent](https://www.anthropic.com/research/multi-agent-research-system) illustrates the additional context and token costs of parallel work. |
| How do you resume a [workflow with dependencies](https://www.hellointerview.com/community/questions/workflow-orchestration-engine/cmrolku5j0f5c08adzdnhw12u)? | Interrupt one file check and one tool wait. | In Resume from the crash, separate [broker acknowledgment](https://www.rabbitmq.com/docs/confirms) from [checkpoint persistence](https://docs.langchain.com/oss/python/langgraph/persistence). Compare lost runs, completed checks repeated and time to resume. |
| [Enterprise RAG](https://www.hellointerview.com/community/questions/rag-system-design/cmoaemvhf1emv09adwqq9wk3f) · What should you cache when four questions repeat? | Only seven generations fit the budget for twelve questions. | In Find the policy, count generations and compare hit time with miss time. For sizing, ten million 768-dimensional float32 vectors alone occupy 30.72 GB. |
| Can a user lose access to a draft and still see an updated public answer? | Revoke access during an indexer outage. | In Access revoked, check Draft and Allowance separately. A [document permission filter](https://learn.microsoft.com/en-us/azure/search/search-document-level-access-overview) at retrieval cannot protect a cache hit that skips retrieval. |
| [LLM serving](https://www.hellointerview.com/community/questions/llm-inference-system/cmmclzsc301v507adlk1botm4) · How should a fleet serve both chat and summarization? | Put a long job just ahead of a chat. | In First token, compare first output with completion and lease. At 100 chats/s × 24 tokens, plan for 2,400 output tokens/s plus prompt work and summaries. [vLLM metrics](https://docs.vllm.ai/en/v0.32.0/features/per_request_metrics/) separate queue time, first token and generation. |
| How much capacity should be reserved for interactive users? | Remove one slot and send three long summaries before the first chat. | In One GPU down, check completed jobs alongside first-token p95. A fast percentile can hide unfinished requests. |

The game uses fixed workflows and simulated costs. It measures routing, access, revision and delivery outcomes. It does not evaluate model reasoning, generated prose or dynamic tool selection. See [Anthropic’s workflow and agent distinction](https://www.anthropic.com/research/building-effective-agents).

## The returns desk · playable in Staff

Follow [one refund workflow](scripts/returns-desk.md) through four incidents. The initial board has Node.js, RabbitMQ, Celery and PostgreSQL. Later goals inherit the previous design. Opening a later goal directly supplies the previous reference board.

| Question | Counterexample | Measured alternative at seed 7143 |
| --- | --- | --- |
| Can the agent wait for approval without blocking the next customer? | Holding the worker delays the slowest receipt to 1,956 ms. Releasing it alone still accepts the obsolete approval. | Releasing the slot and checking the revision yields 90 ms and blocks the stale click. |
| Can the agent retry a payment whose reply vanished? | Reusing one receipt per order loses the postage refund. A fresh key per attempt pays for shoes twice. | Three distinct receipts arrive in at most 214 ms with a durable receipt per action and broker redelivery. |
| How long should the agent remember a policy? | One second costs 600 tokens. Eight seconds serves an old revision. Reading only the first note always misses the current revision. | Two or four seconds work at these arrival times. Both spend 400 tokens and cite current revisions. |
| Can two specialists finish before payment? | Sequential checks push the slowest receipt to 1,048 ms. Parallel dispatch with only one slot still queues the second check. | Two workers or two slots on one worker finish within 640 ms for $35/hr. The retry reuses both findings. |

## Further variations

The first two extend the playable refund workflow. The remaining questions explore capabilities beyond the current fixed agent workflows.

| Prompt | Failure to play | Decision and acceptance test |
| --- | --- | --- |
| 1. [Order assistant](https://www.hellointerview.com/community/questions/order-management-assistant/cmmlcpcr40b5y0fadtiamz5er) · Did the refund happen? | The provider commits a refund, its reply disappears and the worker restarts. A second legitimate refund follows on the same order. | Compare a key per attempt, per order and per intended action. Require two intended effects, no duplicates and a visible final result. Reuse Lost acknowledgement. Add a worker restart between the lost reply and the retry to test whether the key survives. [Stripe’s idempotency contract](https://docs.stripe.com/api/idempotent_requests) illustrates one provider’s semantics. |
| 2. Can an agent wait for human approval without holding a worker? | A manager approves a changed amount from a stale tab. A second reviewer clicks twice. | Persist a pending proposal and bind approval to its revision. Compare worker occupancy, stale approvals applied and unique authorized effects. Reuse workflow persistence and version checks. [Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) illustrate a pause and resume boundary. |
| 3. [Personal notes agent](https://www.hellointerview.com/community/questions/agentic-note-answering/cmwr0m0034iqm01adr5zzykol) · When should search stop? | Two notes conflict and the next query returns the same passages. Include one unanswerable question. | Choose when to fetch the full note, retry or abstain. Score supported answers, correct abstentions and tool calls against labeled cases. Penalize always abstaining. |
| 4. [Tool discovery](https://www.hellointerview.com/community/questions/mcp-tool-discovery/cml091i810bno08adra2fmv5l) · How should an agent choose among similar tools? | A tool is renamed after discovery. Two teams use similar names for different operations. | Compare an eager catalog with selective lookup and refresh. Count correct invocations, invalid arguments, unauthorized effects and context tokens. |
| 5. How should a research agent divide a question? | Three independent sources are followed by a question whose second lookup depends on the first. | Compare fixed parallelism with staged work under one budget. Grade distinct supported claims, repeated reads, spend and completion time. |
| 6. How would you roll out a new agent policy? | The candidate answers faster but repeats a write on a rare retry. | Replay labeled traces with simulated tools. Gate rollout on completed tasks, duplicate effects and cost per successful task. Keep real side effects out of replay. |

## Classic follow-ups

| Interview family | Existing starting point | Ask next |
| --- | --- | --- |
| Short URLs | Short links and The viral link | Does adding shards help one celebrity URL? Compare hot-key load with total throughput. |
| Ticket reservations | Last seat | Two buyers see one seat. Where is the winner decided and how does a retry learn the result? |
| News feed | The reading list and The celebrity problem | A writer gains a huge audience. When should readers pay the merge cost? Measure backlog and feed age. |
| Rate limiting | The night shift | One client retries aggressively. How much legitimate traffic from other clients still gets through? |
| Job scheduling | Dispatch desk and Order fulfillment | Which independent jobs can proceed while an earlier job fails? Separate per-key order from prerequisites. |
| Video delivery | Make a video site | A popular upload arrives during an encoder shortage. Which stage limits time to first playback? |

## Reproducible checks

The Staff golden fixtures at seed 7143 give the following comparisons. Use the same board and workload when testing a single policy change. Reference designs below combine several changes.

| Goal | Starter | Reference |
| --- | --- | --- |
| Two teams, one platform | 0 of 12 correct, 9,000 tokens | 12 of 12, 4,800 tokens |
| Where is my agent? | Slowest POST 1,472 ms | 110 ms, 129 status reads |
| The Monday backlog | Slowest support run 1,558 ms | 418 ms |
| Resume from the crash | Two lost runs | No lost runs or repeated checks, 500 ms to resume |
| Find the policy | 960 ms p95, 4,800 tokens | 380 ms, 1,600 tokens |
| Access revoked | Two private passages and two stale citations | Zero of each, 2,000 tokens |
| First token | Chat first token p95 of 2,103 ms | 765 ms |
| One GPU down | Eight completions | Twelve completions, chat first token p95 of 710 ms |

The optional agent trial changes only the queue lane. Six refunds complete locally and spend 2,400 fewer tokens in aggregate. The specialist path remains unfinished. See the trial tests and policy counterexamples.

Browser checks covered desktop entry from Scenarios into the agent walkthrough, direct entry to all eight goals at 390 × 844 with a 1.25 device pixel ratio, focus on the final story action, independent starts, and reopening the agent lesson after reload. Passing designs and failure cases were verified through the simulation tests. Full manual construction and completion on each board remain untested.
