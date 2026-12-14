# LLM inference platform

At Nova Compute, Bo waits for a chat response while agents summarize archives. Design a shared inference service with limited GPU time.

## First token

Node.js sends each request to the first connected queue accepting its class. Workers take jobs only from connected queues. A GPU finishes its current job before starting another. Each opening wave starts with one summary followed by three chats. Bo cares when the first token arrives.

At 100 chats per second, how many output tokens per second must the fleet sustain? Which measurements are missing for a capacity plan?

Predict where waiting begins. Measure the same requests twice and compare completed work and cost.

## One GPU down

One slot on the largest worker goes offline for the whole run. The first wave brings three summaries just before Bo starts typing. The next two each bring one summary and three chats. Everyone needs a complete answer.

Why could throughput rise while chat feels slower? What would you shed first if another GPU failed?

## Takeaway

Separate time to first token from decode speed. Protecting chat spends capacity that could finish long jobs. Revisit reservations when the traffic mix changes.

Shared slots handle uneven traffic well. Reservations protect a class of requests when long jobs could occupy every slot.

## Author notes

Synthetic labeled cases and fictional costs. Background reading at https://docs.vllm.ai/en/latest/usage/metrics/

[Interview prompt](https://www.hellointerview.com/community/questions/llm-inference-system/cmmclzsc301v507adlk1botm4). The sizing question is a separate thought experiment. Measurements use three waves of four cases in twelve seconds.
