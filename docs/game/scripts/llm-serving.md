# Flight computer

[Play the four shifts](http://localhost:5173/campaign?chapter=flight-computer). A cone is a short question from the pad. A tank stands for 20 tokens of a long engineering report. Tap either cargo stamp on each RabbitMQ building to choose what it takes. A gets first pick. B sees what passes A.

```text
                take → RabbitMQ A → GPU A
Node.js → A?                          ↑
          pass → B? → RabbitMQ B ─────┘ optional fiber
                   │      └──────→ GPU B
                   └── neither accepts → dropped
```

1. **A word from the pad.** A five-tank report arrives just before three chats. Watch the first word arrive and the slot stay occupied. The crew cares about both the first word and the last.
2. **A slot goes dark.** Three nine-tank reports lead the first wave. The largest GPU loses one slot. Route one kind of ticket to a different line. What happens if that line has no working GPU?
3. **Rehearsal budget.** Healthy hardware, two reports and two chats every two seconds. Can the same service meet the deadlines for $23/hr? Compare unused capacity with borrowing.
4. **A wave every second.** The outage returns. Connect B to A’s GPU and look for a job moving to a free slot. A chat already decoding on that slot finishes before the next request can use it.

## Follow a reply

[Watch the floor](../recordings/flight-stream.mp4). On the first shift, press Finish and then See. At Queue, chat 8 is waiting for report 5’s slot. Resume to see chats 6 and 7 use it before chat 8. At GPU, the wait has reached 1,955 ms. At First, one line of paper rises from the brass printer. Tap GPU A’s slot control. The same first word now reaches chat 8 in 741 ms. At Last, the cone arrives. Use Undo to compare the same delivery on the previous build.

Select a number at Crews to keep a particular request in view. The arrows compare nearby requests at the same instant once both have been sent. The magnifier opens that crew’s history during a stream and its package once the final token arrives. A crossed socket costs money and does no work. A shutter covers a slot you haven’t leased.

In the next shift, follow report 9. Close shows how much arrived before the bell. Add one slot and watch Last replace Close. Why can every package now finish while the chats are still late?

[Measured playthrough](../campaign-playtest-report.md#control-room-and-flight-computer)

## Author notes

Synthetic labeled cases and fictional costs. Background reading at https://docs.vllm.ai/en/latest/usage/metrics/

[Interview prompt](https://www.hellointerview.com/community/questions/llm-inference-system/cmmclzsc301v507adlk1botm4). The service uses the shared queue, reservations and outage. Three waves of four requests run over twelve seconds. First measures elapsed time from submission through queueing, prompt processing, decoding one token and the return hop. Only chat first arrivals enter the first-token p95. Completion p95 covers all finished replies. A separate delivery goal counts unfinished work against the service.

A healthy single slot takes 80 ms for a chat prompt or 300 for a report and 12 ms per output token. Two or more live slots on the same GPU add 100 ms to setup and reduce the period to 7 ms. This is a teaching approximation of batch efficiency. It does not group real batches. Each send takes 4 ms to reach the crew. The GPU releases the slot at the last send. An arrival exactly at close falls outside the measurement. See [the shared inference model](../../../app/src/lib/campaign/ai-workload.ts).

Interview extension. At 100 chats per second, 24 output tokens each require 2,400 output tokens per second before archive traffic. Prompt work and arrival bursts also matter.
