# The hosting bill

## Design challenge

Payslip reads continue during payroll. Compare reserving capacity for reads with letting payroll borrow it. Check the oldest batch and the cost of unused coverage.

Start with the supplied inputs. Build the service and keep your design as demand changes. Use the trace to explain one missed promise and the cost of fixing it.


*Junior*

Orbit Payroll closes its books every 30 days. Staff still need payslips while batches run.

Payroll peaks once a month. Compare unused contract hours with the bill for renting the rest.

## Goal 1 · Payday at Orbit Payroll

You run the service employees use to download payslips. Three small machines handle everyday visits. For the last five days of each 30-day cycle, the same fleet also prepares the next payslips.

That takes the total to eight machines. Finance caps the quarter at 2,000 credits. After each batch, idle machines still cost money until you release them.

A contract discounts a fixed amount of standard rental use each hour. Extra use costs the regular rate.

Example · one quiet hour

```
covered = 5
rented  = 3
unused  = 2
```

You paid for all five. Those two spare discounts can’t be saved for payday. Look for **Unused coverage** in the bill.

Serve at least 98% of demand for at most 2000 credits. No single shortage can last more than 12 hours.

After measuring, use the day slider below the result to inspect a particular day.

## What you learned

Idle machines keep costing money after a batch finishes. A commitment pays off on demand that recurs every hour. Unused coverage expires, so buying enough for payday can leave you paying for idle capacity all month.

## Review notes

Calendar · capacity and cost. Retain puzzle.
