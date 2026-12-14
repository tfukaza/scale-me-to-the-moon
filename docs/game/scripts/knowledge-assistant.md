# Enterprise knowledge assistant

Design a retrieval-augmented generation (RAG) service for Moonrise News. Can Rae ask about a travel allowance and get an answer backed by a current policy?

## Find the policy

The app can scan a policy in PostgreSQL or retrieve matching passages through a search index. Redis stores answers by question. A hit skips generation, but an earlier reader may have had different permissions.

Estimate the storage for ten million passages with 768 float32 values each. What would you measure before adding another retrieval stage?

Predict where waiting begins. Measure the same requests twice and compare completed work and cost.

## Access revoked

At 2 s the allowance changes and Rae loses membership. Only members may see drafts. The indexer disconnects from 1.8 to 2.4 s. The publisher emits an event for every edit. Can you protect the draft and still cite the new amount?

How would you invalidate answer caches after a permission change? How would you evaluate retrieval separately from generation?

## Takeaway

Measure the retrieved passage and the cited revision separately. Wider search costs time. A relevant passage may still be outdated or private.

Source checks trade latency for freshness. Versioned indexes can reduce reads when permissions change rarely, provided revocations still take effect on time.

## Author notes

Synthetic labeled cases and fictional costs. Background reading at https://learn.microsoft.com/en-us/azure/search/search-document-level-access-overview

[Interview prompt](https://www.hellointerview.com/community/questions/rag-system-design/cmoaemvhf1emv09adwqq9wk3f). The sizing question is a separate thought experiment. Measurements use three waves of four cases in twelve seconds.
