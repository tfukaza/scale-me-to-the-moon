# The returns desk

How can a support agent move money safely while people, tools and other agents work at different speeds? By the end, explain which decision a human approved, which effects actually happened and what evidence the agent used.

## A manager’s old tab

At Finch Outfitters, Lin opens a $40 refund for a coat. Half a second later the customer keeps the belt and the proposal drops to $30. Lin clicks the old tab at two seconds. Should that approval still work? Lin approves the new version separately at 4.2 seconds.

Meanwhile, two other approvals for order 82 arrive at 0.2 and 1.4 seconds. One covers shoes and one covers postage. They need receipts within 700 ms of approval. A worker can wait with the proposal or put it aside until Lin clicks. Try changing just that wait. Check who got paid, then ask which version the click authorized.

## The missing receipt

The shoe refund goes through but its reply disappears. A worker that gives up leaves the customer guessing. Trying again may pay twice. Compare the identifiers on both attempts with the postage refund. Which requests must share a receipt? Which need separate receipts?

## What the agent remembers

Now the agent must cite the current return policy before issuing each refund. The most similar note is an older draft. Retrieving more notes lets it choose the newest revision, at 100 tokens per note. Redis can remember the chosen note. The policy changes after three seconds. Which questions could share the same answer? Compare the citations for shoes, postage and the coat on a 400-token budget.

## Two specialists, one payment

The store now asks a warehouse agent to confirm arrival and a billing agent to verify the original charge. Each needs 400 ms. Both must finish before the payment tool runs. Trace the shoe refund from approval to receipt. Which work can overlap? Which steps should repeat when the tool reply disappears? Keep every earlier promise on a $35 hourly lease.

## Author notes

The scenario owns records, timing, targets and coaching. The application resolves approval scope, worker release, key selection, retrieval and prerequisite scheduling. Reuse Engine events, BrokerQueue, WorkerSlots, ConfirmationJoin, recordEffect and the shared cache. No engine changes. Check applicability with an unrelated publishing workflow. Times and costs are fictional. See [interview research](../interview-questions.md), [interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts) and [idempotent requests](https://docs.stripe.com/api/idempotent_requests).

## Playtest

From Scenarios → Staff, the desktop walkthrough measured three receipts, one unapproved effect and a 1,956 ms maximum wait on the first starter. Direct entry opened all four goals at 390 × 844 and 1.25 device pixel ratio. Reload and Review lesson worked on the first goal. The last starter measured 1,048 ms with 400 retrieval tokens and no stale citations. The menu illustration was checked at desktop and phone widths and after resizing.

The [recorded comparisons](../interview-questions.md#the-returns-desk--playable-in-staff) use simulation tests for full progression, counterexamples and alternate wins. Manual construction of all four winning boards in the browser remains untested. The manager clicks and agent checks are scripted events on the shared clock.
