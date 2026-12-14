# Orbit Books · Part 2 — The marketplace

## Design challenge

Can one indexed store serve Jo’s checkout, history and recommendations? The gap between requests falls from 28 to 22 ms. Compare waiting time per store and the lease before splitting traffic.

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Route orders, product pages, activity and recommendations while keeping the store within budget.

Orbit Books now hosts independent sellers. Jo follows a recommendation, opens a laptop, buys it and checks her history. A fault splits the checkout. Route each request, then inspect the chosen stores. Which records must change together? Which keys match the fields Jo supplies? Check examined rows, queue delays and the active lease before adding another store.

## Goal 1 · Orbit Books becomes a marketplace

You expanded Orbit Books from books to laptops. Now independent sellers have joined. Jo follows a recommendation, checks a laptop, orders it and opens her account history.

Node.js routes each request. A failure interrupts checkout after the order write and before stock is reserved. Separate writes leave half an order. A transaction rolls both changes back together.

Checkout already uses PostgreSQL. Sharing it saves rent, but product and history reads then wait in the checkout queue. A separate store buys an independent queue. The exercise preloads each option and charges only for active stores.

Jo knows her account number. Choose where Node.js sends each request, then inspect the chosen database. Which key groups her events? Which ordering lets you stop after ten?

Products need laptop attributes. Recommendations must find Rae through Bo and Cy even with 140 extra contacts. More hops reach farther. A neighbor limit saves work but can hide a connection. PostgreSQL and MongoDB each cost $12/hr. Each other active store costs $10/hr.

Return at least 95% correct within 200 ms. Spend at most $34/hr on active storage.

Look for incomplete results as well as queues. Which workloads benefit from their own store?

Which requests can afford to share a database?

## What you learned

Using several storage technologies is called polyglot persistence. Each can fit a different query, but each adds a lease, maintenance and another system to operate.

## Review notes

Apply the database Tutorials independently. Separate routes and layouts.
