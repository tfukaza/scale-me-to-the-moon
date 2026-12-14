# Last seat

*New Grad*

Two fans race for the last front-row seat at Orbit Hall. When the first fan abandons checkout, let the next fan buy it without honoring an expired reservation.

Two buyers see A1. Follow the hold ID through reassignment and check the exact moment a late payment arrives.

## Goal 1 · The last seat in the front row

You run online booking for Orbit Hall. A fan picks a seat, then enters payment details. The box office sets the seat aside for a short time. This temporary reservation is a **hold**.

Ada and Bo tap A1 within 10 ms of each other. The booking app checks a row in MySQL, the hall’s database. Both requests could see “available” before either saves a hold. This timing problem is a **race condition**.

Ada gets there first but leaves without paying. Her hold expires and Bo tries again. Now a delayed payment request from Ada’s old checkout could arrive while Bo is paying.

The seat number tells the app which chair someone wants. How can it tell which visit to checkout a payment belongs to?

Each reservation gets a unique **hold ID** and an expiry time. Bo’s new hold is H3. Ada’s old one was H1.

Expected A1 row after reassignment · times in ms

```
seatId: A1
holdId: H3
customer: Bo
expiresAt: 4500
sold: false
```

The replay tests mismatched checkouts too. What if a request names Bo but carries Ada’s old hold H1? What if it carries H3 but names Ada?

Answer all eight requests on time. Sell A1 only to Bo on his new hold. In a separate test, Cy’s payment for B7 reaches storage exactly at expiry. The box office considers that too late, so B7 must stay unsold.

**Server read** lets the app decide early, but both shoppers can see A1 free. At **Database commit**, MySQL checks availability and saves the hold in one step. That’s an **atomic conditional write**. A competing request may have to wait.

Compare the first two replies. Even if only Ada wins that race, which later checkouts still go through?

Which fields must still match when MySQL saves the payment? Which clock decides whether the hold has expired?

## What you learned

A seat number identifies the seat. A hold ID identifies one opportunity to buy it. Even the same customer might reserve the same seat twice.

Check the hold, buyer and expiry in the same **atomic** operation that records the purchase. Otherwise a valid hold could change between the check and the sale.

## Review notes

Apply commit-time checks to concurrent buyers. Retain puzzle.
