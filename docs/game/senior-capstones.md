# Senior capstones

New Grad and Junior scenarios combine related decisions on smaller boards. Senior chapters are different. Each one is **a full one-hour system design interview** ("design a video site") played on one board that grows from a near-blank start. This doc proposes the format and the first four capstones. The video site is built (December 2026); the others are proposals.

## Why

Senior interviews ask for an end-to-end design. You clarify requirements, sketch a first design, then defend it against scale, hot spots, failures and cost. A string of bite-sized levels never makes the player hold the whole system in their head. Capstones do: fewer chapters, each longer and more involved.

## Format

A capstone is one chapter of 5–6 acts, about 45–60 minutes. Each act is a workload in the chapter. There is no `separateBoards`, so the board carries over from act to act.

| Act | Interview phase | Built on |
| --- | --- | --- |
| Brief | Story: who the customer is and what they built first | StoryWindow opening |
| Requirements | Clarify users, read/write mix, latency target and durability; back-of-envelope estimate | `choice` cues; the answers set the act's demand |
| First design | Build from a near-blank board until the starting traffic passes | build/wire objectives, Measure |
| Scale twists (1–2 acts) | 10× traffic, a hot key, a write-heavy feature | a new offer per act, a twist page and a pros/cons page |
| Failure | Lose a zone, a provider or a worker mid-job | fault schedules (Redundancy, Incident Lab) |
| Debrief run | Replays every earlier act's traffic at once on the final board | one combined offer and the scorecard: p99 latency, errors, correctness, monthly cost |

On top of the [quality bar](curriculum.md#quality-bar):

- **Requirements, not machines.** Objectives state what must hold ("p99 under 300 ms", "no seat sold twice"), never which machine to buy.
- **Several designs pass** each act, at different costs.
- **Reference designs.** The debrief compares the player's board with one or two reference designs and their trade-offs.
- **Guarantees become acts.** Schema design, replication and commit acknowledgement (the old Senior focus) become acts inside capstones. Build on the [New Grad publishing scenarios](sql-vs-nosql.md) when testing schema design. Stay online remains hidden.
- **Shared engine only.** Capstones run on the shared factory web engine. New behaviour (multi-step requests, tokens, KV slots) goes in the shared core as profile data, never as a bespoke model. See [engine-level fixes](simulation-engine.md).

## 1. Make a video site (build first)

A cooking school's creator platform becomes a public video site. This is the classic interview prompt, and it reuses the most existing equipment.

1. **Requirements.**
   - Upload size.
   - Watch-to-upload ratio (about 1000:1).
   - Time-to-first-frame target.
2. **First design.** App, PostgreSQL for metadata, S3 for the files.
3. **Uploads back up the web app.** Transcoding is slow, CPU-heavy work. It moves to RabbitMQ and FFmpeg workers, which save a receipt when they finish.
4. **A video goes viral.**
   - Cloudflare in front of the video segments.
   - Redis for watch-page metadata.
   - Hot-key pressure on one video.
5. **View counts and trending.**
   - Counters are write-heavy, so views go through Kafka into ClickHouse aggregates. The page shows counts that are eventually consistent.
   - Schema act: how comments and likes are laid out (the publishing tutorial’s embedded and referenced authors).
6. **A storage zone fails mid-upload.**
   - Replication and failover (Stay online material).
   - Resumable uploads.

### As built

The chapter `video-site` has six acts on one board, all on the shared factory engine (`campaign/video-acts.ts`, `video-plan.ts`, `video-scripts.ts`, `video-designs.ts`). A later act starts from the reference answers to the acts before it. Each act's passing and failing designs are pinned in `campaign/__tests__/video-site.test.ts`.

| Act | Traffic and twist | Passing design | Designs that fail |
| --- | --- | --- | --- |
| `video-first-design` | 24 pages, 36 segments, 0.4 uploads (40 MB) a second; three estimate questions first | PostgreSQL + S3, Node.js 2× (or two Node.js behind NGINX) | No S3; Node.js 1×; Node.js 3× is over $48 |
| `video-uploads` | 3 uploads a second of 120 MB 4K | RabbitMQ + FFmpeg 2× (or two FFmpeg), Node.js back to 1× | Node.js 4× inline; a queue with no workers; one FFmpeg 1× falls behind |
| `video-viral` | 5× viewers, 80% on one video | Cloudflare in front + Redis + Node.js 2× | Cloudflare alone; PostgreSQL 3× instead of Redis is over $70 |
| `video-views` | A view per watch, hot on one row | Node.js → Kafka → ClickHouse, batched once a second | Row increments time out on the row lock; PostgreSQL 3× still fails; Kafka with no reader counts nothing |
| `video-zone-failure` | Site A dark 6–12 s, Site B 16–22 s | Node.js + PostgreSQL replica + Redis in Site B (or a 3× replica) | Everything in one site, either one; no replica; a 1× replica is swamped |
| `video-debrief` | Everything at once with the drill; three interview questions | The starter (every reference) | Without the Site B copies, the zone-failure area misses |

Simplifications, stated in the scripts: S3, Cloudflare and the managed queue, log, workers and analytics store span both sites; a replica serves reads only (promotion is the Availability chapter's topic); requests in flight when a site loses power are lost, so the failure limit is 5%. Resumable uploads and the comments/likes schema act are not built.

Engine work this added to the shared core:

- request classes of very different sizes in one run (`RequestClass`, `factory/class-stats.ts`);
- job queue and transcode workers on `BrokerQueue` and `WorkerSlots` (`factory/media-jobs.ts`, `game/stations/{broker,encoder}.ts`);
- object storage with egress billing, a CDN that keeps segment copies, an event log with batch flushes and an analytics store (`game/stations/{object,edge,stream}.ts`);
- row locks by reservation (`LockReservations` in `game/resources/locks.ts`) for counter increments;
- site outages (`SiteOutage` in `game/engine/faults.ts`): a whole site goes dark and every route leaves it out once health checks notice.

## 2. AI support agent (agentic LLM)

An outdoor-gear retailer replaces its FAQ bot with an agent in the chat window. The agent can look up orders, start returns and issue refunds.

1. **Requirements.**
   - Conversations per minute at peak.
   - Time to first token under 2 s.
   - No refund is ever paid twice.
   - A budget in dollars per conversation.
2. **First design.** Chat gateway → agent orchestrator → hosted LLM API. Tools query the existing orders PostgreSQL. It works at low traffic.
3. **Agents multiply load.** One customer message becomes a loop of think → tool → think → tool → answer: about 4 LLM calls and 6 queries. The orders database was sized for humans and falls over.
   - Options:
     - a read replica or cache for tool reads;
     - a per-conversation step budget;
     - batched tool calls.
4. **The token bill and the provider's 429s.** The hosted API limits tokens per minute, and the bill explodes. Options, with pros and cons:
   - **Prompt/prefix caching** of the long system prompt and tool list. A cheap, large win. It only helps when the prefix stays the same.
   - **Model routing.** A small model takes easy turns and escalates when it fails. It is cheaper and faster, but answer quality drops and escalation adds latency.
   - **Semantic cache** for repeat questions. Very cheap, but it can serve stale or wrong answers.
   - **Self-hosted vLLM on GPUs.** The cost is fixed and there is no rate limit, but someone has to run it and pay for idle GPUs.
5. **GPU serving deep dive** (if self-hosted, or as the stretch act).
   - Each GPU's KV-cache memory is drawn as slot rows (the Size the request path visuals).
   - Continuous batching fills the slots, and long conversations hog them. A long prompt's prefill delays everyone's first token.
   - Levers:
     - the batch limit;
     - a context cap;
     - routing a conversation back to the GPU that already holds its prefix.
6. **Side effects and failures.**
   - The refund tool times out and the agent retries. An idempotency key stops the double refund (callback to Lost acknowledgement).
   - Large refunds wait in a human-approval queue.
   - An agent worker crashes mid-task. Durable workflow checkpoints let the run resume (callback to Worker recovery).
   - The LLM provider goes down. Fall back to a second provider or the small self-hosted model.

Debrief scorecard:

- p95 time to first token;
- resolved-conversation rate;
- duplicate refunds (must be 0);
- cost per conversation.

New equipment:

- **Hosted LLM API.** A remote with a tokens-per-minute limit and a price per token.
- **Inference server** (vLLM on a GPU). KV slots, a batch limit, tokens per second.
- **Vector store** for retrieval over policy docs. pgvector as a PostgreSQL module, compared with a dedicated store.
- **Workflow engine** (Temporal-style) for durable agent runs.

New engine work:

- **Looping requests.** A request revisits a node k times, with k drawn per request.
- **Streamed replies.** Time to first token is measured separately from finish time.
- **Token accounting.** Tokens are the unit of work at LLM nodes.
- **Prefix-cache hits.** Rules for when a shared prompt prefix skips prefill.
- **Answer quality.** Each model tier has a pass rate per task class.

## 3. Concert on-sale (flash-sale ticketing)

A stadium tour goes on sale at 10:00. Two million fans arrive for 60,000 seats.

1. **Requirements.**
   - Fairness.
   - No overselling.
   - Holds expire after 8 minutes.
2. **First design.** App and PostgreSQL with a row lock per seat. It collapses on the hot rows.
3. **Virtual waiting room.** Admission rate traded against how long fans wait. A queue absorbs the spike.
4. **Seat holds with expiry.** Redis TTL holds compared with database reservations. Grading counts seats sold twice.
5. **Payments.**
   - Provider latency and retries, handled with idempotent checkout.
   - Commit acknowledgement: does a synchronous replica confirm before the fan sees "you got it"?
6. **Region failover** while the sale is live.

Reuses Midnight Drop, Auction Night and Last seat mechanics as acts. New engine work:

- a waiting-room admission meter;
- hold expiry.

## 4. Group chat (later)

- WebSocket gateway fan-out.
- Message ordering per chat.
- Offline delivery and presence.
- The hidden Chat catch-up chapter as an act.

It needs long-lived connections and fan-out in the engine, the most new work of the four, so it comes last.

## Considered, not planned

- **Background coding agents.** A sandbox fleet, repo clone caching and 20-minute jobs. A good Staff-rank sequel to the support agent.
- **Ride hailing.** Its geo index overlaps Index updates.
- **News feed.** Fan-out on write vs on read is a good topic, but it overlaps Group chat.

## Order

1. **Video site.** It proves the format (acts on one board, the combined debrief run) with existing equipment. The Senior tab opens once it meets the bar.
2. **AI support agent.** The trend piece. Its LLM and GPU nodes are the main new engine work.
3. **Concert on-sale.**

The former Blog data workloads now appear in New Grad. Keep the Senior capstones focused on applying those decisions in a larger system.

## Research notes (December 2026)

- AI system design rounds ask how to wrap LLMs into products:
  - agent loops with bounded autonomy (step limits, allowed tools, human review points);
  - retrieval;
  - guardrails;
  - cost and latency budgets;
  - evaluation;
  - multi-tenant access.

  Sources: [Design an Agentic AI System](https://levelup.gitconnected.com/design-an-agentic-ai-system-a-new-class-of-system-design-question-fdf692ac8825), [How to Answer AI System Design Interview Questions](https://www.kdnuggets.com/how-to-answer-ai-system-design-interview-questions), [The Agentic System Design Round](https://www.educative.io/courses/google-forward-deployed-engineer-interview/xlvGOX7Lwrq), [AI System Design Interview Questions](https://levelup.gitconnected.com/ai-system-design-interview-questions-with-examples-1da61fa425e8).
- LLM serving is limited by KV-cache memory. The main techniques:
  - paged KV allocation (vLLM PagedAttention);
  - continuous batching;
  - chunked prefill;
  - prefill/decode disaggregation;
  - cache-aware routing.

  Sources: [Survey on Efficient Inference for LLMs](https://arxiv.org/pdf/2404.14294), [LLM Inference Serving survey](https://arxiv.org/pdf/2407.12391), [Survey of LLM Inference Systems](https://arxiv.org/pdf/2506.21901v1), [Vesta](https://arxiv.org/pdf/2610.14686).
