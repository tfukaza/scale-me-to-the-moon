# Comet Parcel · Part 2 — Order fulfillment

*New Grad*

Help Comet Parcel reserve stock, print the latest address and remember which orders are ready after a restart.

The depot can schedule scans. Now a parcel must wait for stock, the correct address and a durable payment confirmation.

## Goal 1 · The last backpack

You helped Comet Parcel schedule scans. Now the depot needs to know which parcels are ready to scan. A hiking shop has hired your team to handle its orders. The pickup van is due any minute.

Lina wants the last blue backpack for a weekend hike. A second shopper has just ordered the same bag. Only one can get it.

The warehouse sets the bag aside for the first order it can fill. That’s a **reservation**. The driver needs to know which order won.

The shipping job depends on the reservation succeeding. Engineers call that relationship a **dependency**.

For each order, the shop’s Node.js app sends two jobs to a queue in RabbitMQ. One Celery worker can reserve the bag while the other tells the van driver to collect it.

The shop chose **Parallel** so both workers could stay busy. Will the two jobs finish in the order they started?

| Time | Worker A | Worker B |
| --- | --- | --- |
| 0 s | Reserve | Ship |
| 1 s | Still checking | Finished |
| 3 s | Reserved | Too late |

A queue can deliver jobs in order even when workers finish them in reverse. Look for **Reservation missing** in the Shipment column.

Lina is order 1. Orders 2 and 3 are for other items in stock. Order 4 is the second request for the backpack.

Ship orders 1 to 3 by **8 seconds**. Never ship before a reservation succeeds. Order 4 must stay behind.

**Measure** the checkout. Find Lina’s order under **Order progress**.

Parallel works for independent parcels. Here jobs can overtake each other. **One at a time** waits for each job to end, leaving the second worker idle. Will waiting alone keep the sold-out bag off the van?

With one job at a time, each pair takes 4 seconds. Only two fit before pickup. Order 4 can still trigger a shipment even after the warehouse says “Sold out.”

In a **Celery chain**, the app specifies the next task in advance. The worker submits it only when the first task succeeds. Here an empty shelf fails the reservation.

Different orders can run side by side. This works because the shop knows both steps at checkout.

One order · pseudocode

```
reserve(order_id)
  on success: ship(order_id)
```

For order 4, the reservation fails. The worker never sends the shipping job.

Follow the reservation, then trace what happens if the bag is available.

## Goal 2 · A call from Lina

The hiking shop has set aside Lina’s backpack. She calls Comet Parcel from the trail station. “Could you send it here instead of my house?”

The clerk submits her new address and immediately asks for a shipping label. If the printer uses the old address, the bag will miss her hike.

At checkout we knew the next step in advance. Now the customer can edit an address at any time, and the clerk decides when to print. Neither action automatically triggers the other.

This board follows those two requests at the label desk. Each update arrives first, but the printer could finish before the new address is saved.

Making every label wait behind Lina’s address change could delay the whole van. The label desk uses a broker with a **Grouped FIFO** queue. Node.js gives each request a group, like a separate line at the counter.

Here the queue waits for one job to finish before giving a worker the next job in that group. The other worker can take a job from another group.

Every request has its own **job ID**. The update and the print request also carry the same **order ID** because both concern Lina’s purchase.

The app uses Job ID to group messages today. That gives each request a line of its own.

| Job ID | Order ID | Work |
| --- | --- | --- |
| 1 | 1 | Update · 3 s |
| 2 | 1 | Print · 1 s |

The clerk’s request arrives a quarter of a second after the update. Which address will be on the label?

Two other customers have changed their addresses too. Print all three labels by **8 seconds** without using a single old address.

First, **Measure** with Job ID. Look for **Old address** in the Label column for order 1. Which requests should wait for each other?

The print job beat the update. Putting all six jobs in **One group** would fix the race. What happens to the second worker?

One group makes all customers wait for each other. Use the **order ID** as the **ordering key** so only related tasks wait. The broker preserves arrival order. It cannot fix a print request sent before the address change.

## Goal 3 · A bigger job for Comet Parcel

Lina’s backpack reached the trail station. Now the hiking shop wants Comet Parcel to decide when a paid order is ready for the van.

Until now, the shop handled payment separately. For the next van, you have four new orders, numbered 1 to 4. This time each shipment needs proof of both payment and stock.

The bank sends a payment confirmation. The warehouse sends a stock confirmation. Each sends just once and includes the order number.

This board follows the **dispatcher**, the part of Node.js that decides when to put a shipping job in RabbitMQ. The label desk still handles addresses separately.

Putting messages in order can’t tell us whether we have both checks. The dispatcher matches the two messages by order number. That’s called **correlation**.

It keeps a checklist in **memory**, the space a running program uses to remember things. This is fast and needs no extra equipment.

| Time | Message | Action |
| --- | --- | --- |
| 2 s | Payment | Remember it |
| 6 s | Stock | Ship if paid |

Order 3 gets stock first. The dispatcher needs a separate checklist for each order.

The team needs to restart Node.js for an update at **5 seconds**. RabbitMQ and both workers will stay online.

At that moment, which half of order 2’s checklist does Node.js need to remember?

Ship all four orders by **11 seconds**, each with both confirmations.

**Measure** the same messages with and without the restart. Compare the checklists for orders 2 and 3.

When Node.js restarted, it lost the checklists in memory. Order 2 had already been paid for. Order 3 already had stock. Neither provider sends the missing confirmation again.

What if we saved each check in a database outside Node.js? **PostgreSQL** can keep one row per order. The dispatcher can read that row even after it restarts.

Use the **order ID** to find the row and update just the field named by the incoming message.

Example row · order 2 at 2 seconds

```
order_id = 2
paid = true
stock_confirmed = false
```

Here **false** means we’re still waiting. At 6 seconds the warehouse confirms stock. If the payment survived the restart, both checks are now true.

Information that survives a restart is called **durable state**. Saving each check in PostgreSQL costs an extra $12/hr and adds 50 ms per update here.

Memory was enough during healthy practice. For this pickup, connect the database and tell Node.js to use it. Can all four parcels still make the deadline?

## What you learned

**Chain** the steps when you know what comes next. A failed reservation stops its shipment.

**Group by order** when requests arrive separately. A label waits for its own address change while other orders keep moving.

**Save progress** when two confirmations can arrive in either order. PostgreSQL kept the first one through the restart, so the second could release the shipment.

## Review notes

Each goal supplies the task route and two workers. Choose workflow and group on Node.js. Install PostgreSQL for the restart. Share grouping and receipt handling.
