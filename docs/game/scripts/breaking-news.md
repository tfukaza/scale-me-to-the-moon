# Moonrise Replication · Part 2 — Breaking news

*Junior*

A database connection breaks just as the newsroom posts a correction. Protect confirmed edits and get the reporters writing again after an outage.

The replica helped Rae read corrections. If the primary disappears after Saved, which copy can prove the edit survived?

## Goal 1 · The school notice changed back

Your replica helped Moonrise News handle the morning rush. Now Rae needs it to protect corrections too. Yesterday a storm closed the schools. Rae changed the headline from “Schools open” to “Schools closed” and saw **Saved**.

A split second later, a database server failed. When the site came back, parents saw “Schools open” again. How could a saved correction disappear?

The newsroom already runs two PostgreSQL servers. Node.js sends Rae’s edits to the **primary**. The **secondary**, also called a **replica**, keeps a copy of the same stories.

The primary sends changes to the replica. Select each step below to see which headline each server held yesterday.

The site recovered from the replica before it got the correction. Both servers are back. When should PostgreSQL send a **write acknowledgement**, the reply that tells the app to show Saved?

**Acknowledge locally** replies as soon as the primary commits the edit to its own storage. Rae gets a fast answer, but the only copy of her change may still be on that server.

**Wait for replica** delays the reply until the second server confirms it applied the edit. This form of **synchronous replication** protects the correction if the primary fails, at the cost of a longer wait.

The connection is healthy for this drill. Both edits must reach both servers before Rae sees **Saved** for each one.

| At Saved | Primary | Replica |
| --- | --- | --- |
| Local reply | Closed | Open |
| Wait for replica | Closed | Closed |

Which headline would parents see if the primary failed at that moment?

## Goal 2 · A cable goes quiet

Rae has another update for parents. This time the link between the two PostgreSQL servers goes down. The primary can still save her edit, but it can’t send it to the replica.

Monitoring warns Node.js before Rae taps Save. With **Wait for replica** still in effect, should the app send her edit to the primary?

**Accept edits** lets the primary commit. In this drill the app stops waiting after 500 ms. That **timeout** means Rae got no answer. Her edit is still on the primary and can reach the replica when the link returns.

**Pause edits** turns down the save before it reaches PostgreSQL. Rae knows to keep her draft and try again later. This only works if the app knows about the break in time.

Confirm both healthy saves on two servers. Decline the isolated save before it commits.

| Time | Replication |
| --- | --- |
| 1,300 ms | Link breaks |
| 1,800 ms | Rae tries to save |
| 2,700 ms | Link restored |

What should Rae see during the break?

## Goal 3 · The primary loses power

The link is back and both servers have the latest school notice. Now the primary loses power just as Rae needs to publish the reopening time.

Readers can still open the school closure notice on the read-only copy. Who can change it?

**Keep read-only** leaves recovery to an operator. **Promote replica** lets the surviving database become the writer. This switch is called **failover**.

The recovery service first blocks the old writer, a safeguard called **fencing**. Otherwise two writers might accept conflicting changes. Detection and fencing take 600 ms here.

Protect both healthy edits and decline the isolated one as before. Recover a writer within **1,000 ms** and lose zero confirmed edits.

| Time | Event |
| --- | --- |
| 4,000 ms | Primary offline |
| 4,600 ms | Recovery check |

How much of the recovery deadline remains when the service checks the copy?

## What you learned

Waiting for a copy protected confirmed edits. During the network break, the app gave up the ability to publish so Rae could tell which drafts remained unsaved.

**Failover** restored a writer. The time to restore service and the amount of data lost are separate measures of recovery.

## Review notes

The morning edition’s replica and both cables are in place. Retain puzzle.
