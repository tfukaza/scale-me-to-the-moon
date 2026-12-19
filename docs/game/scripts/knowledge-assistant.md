# Enterprise knowledge assistant

Design a retrieval-augmented generation (RAG) service for Moonrise News. Can Rae ask about a travel allowance and get an answer backed by a current policy?

## Find the policy

The app can scan a policy in PostgreSQL or retrieve matching passages through a search index. Redis stores answers by question. A hit skips generation, but an earlier reader may have had different permissions.

Rae asks about the allowance at the start, then again three and six seconds later. A scan takes 900 ms and an index lookup takes 320 ms. Either path spends 400 tokens to generate a fresh answer. Try a four-second cache lifetime. Which question needs a second generation? Compare the source and time for each Allowance row. Can every answer arrive within 600 ms on 2,800 tokens?

## Access revoked

At 2 s the allowance changes and Rae loses membership. Only members may see drafts. The indexer disconnects from 1.8 to 2.4 s. The publisher emits an event for every edit. Can you protect the draft and still cite the new amount?

Rae can still read the public allowance. What should the next Draft and Allowance rows say? A cache hit may reuse a private answer. A miss may fetch an old revision from the index. How would you distinguish those failures?

## Takeaway

Check who may see an answer and which revision it cites separately. A fast answer can fail either test.

Source checks trade latency for freshness. Versioned indexes can reduce reads when permissions change rarely, provided revocations still take effect on time.

## Author notes

Synthetic labeled cases and fictional costs. Background reading at https://learn.microsoft.com/en-us/azure/search/search-document-level-access-overview

[Interview prompt](https://www.hellointerview.com/community/questions/rag-system-design/cmoaemvhf1emv09adwqq9wk3f). The scenario reuses cache lifetime, authorization and index replay. Only the teaching changes. The fixed cases measure access and revision correctness, without scoring generated prose. Measurements use three waves of four cases in twelve seconds.

Interview extension. Ten million 768-dimensional float32 vectors need 30.72 GB before index overhead and metadata.
